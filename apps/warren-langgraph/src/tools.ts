/**
 * Tools that let an agent ask Warren's repository index about a codebase instead of
 * reading files: where a symbol is, what a file declares, what imports it, what a change
 * could reach. Answers are short text with `path:line` references.
 *
 * Each call uses the credential of the task that is running (execution.ts), so the
 * tools reach only that task's project, and only while its lease is live. Warren must be
 * started with WARREN_EXECUTION_REPOSITORY_READ=true (ADR 0023).
 */
import { tool } from "@langchain/core/tools"
import { assertTokenSafeUrl, reveal } from "bunny-warren/worker"
import { z } from "zod"
import { currentExecution, type Execution } from "./execution.ts"

export interface RepositoryToolsOptions {
  /** Base URL of the Warren API. */
  readonly warren: { readonly baseUrl: string }
  /** Name of the repository in the task's project. */
  readonly repository: string
  /** Most lines one answer may hold. Default 40, at most 200. */
  readonly maxResults?: number
}

const SYMBOL_KINDS = [
  "function",
  "class",
  "interface",
  "type",
  "enum",
  "variable",
  "namespace",
  "method",
  "property",
] as const

/** A path as the index stores it: relative, forward slashes, no `.` or `..` segment. */
const Path = z
  .string()
  .min(1)
  .max(1024)
  .describe("File path relative to the repository root, with forward slashes")

interface SymbolRow {
  path: string
  name: string
  kind: string
  exported: boolean
  startLine: number
  endLine: number
}
interface Edge {
  path: string
  specifier: string
  kind: string
  toPath: string | null
}

class Refused extends Error {}

export function repositoryTools(options: RepositoryToolsOptions) {
  assertTokenSafeUrl(options.warren.baseUrl)
  const base = options.warren.baseUrl.replace(/\/$/, "")
  const most = Math.min(200, Math.max(1, Math.trunc(options.maxResults ?? 40)))
  /** Repository id by project: one tool set may serve tasks of several projects. */
  const ids = new Map<string, string>()

  async function get(execution: Execution, path: string): Promise<unknown> {
    const response = await fetch(`${base}/v1/projects/${execution.projectId}/repositories${path}`, {
      headers: { authorization: `Bearer ${reveal(execution.credential)}` },
      // A redirect could carry the token to another host.
      redirect: "error",
    })
    const answer = (await response.json().catch(() => null)) as {
      error?: { code?: unknown; message?: unknown }
    } | null
    if (response.ok && answer !== null) return answer
    const code = typeof answer?.error?.code === "string" ? answer.error.code : "unknown"
    if (response.status === 404) throw new Refused("not in the index")
    if (response.status === 403) {
      throw new Refused("the repository index is not open to this task (ask an operator)")
    }
    if (response.status === 400 || response.status === 422) {
      const message = typeof answer?.error?.message === "string" ? answer.error.message : code
      throw new Refused(`invalid request: ${message}`)
    }
    throw new Error(`warren answered ${response.status} ${code}`)
  }

  async function ask(area: string, query: Record<string, string | undefined>): Promise<unknown> {
    const execution = currentExecution()
    if (execution === undefined) throw new Refused("this tool only works inside a Warren task")
    let id = ids.get(execution.projectId)
    if (id === undefined) {
      const listed = (await get(execution, "?limit=500")) as {
        repositories: { id: string; name: string }[]
      }
      id = listed.repositories.find((r) => r.name === options.repository)?.id
      if (id === undefined)
        throw new Refused(`no repository named ${options.repository} is indexed`)
      ids.set(execution.projectId, id)
    }
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) search.set(key, value)
    }
    return get(execution, `/${id}${area}?${search}`)
  }

  /** Runs one question; what the agent cannot fix by itself is thrown, the rest is told. */
  const answering =
    <I>(work: (input: I) => Promise<string>) =>
    async (input: I): Promise<string> => {
      try {
        return await work(input)
      } catch (err) {
        if (err instanceof Refused) return err.message
        throw err
      }
    }

  const lines = (items: readonly string[], truncated: boolean, none: string): string => {
    if (items.length === 0) return none
    const shown = items.slice(0, most)
    const more = truncated || items.length > most
    return more
      ? `${shown.join("\n")}\n(more results exist; narrow the question)`
      : shown.join("\n")
  }
  const limit = String(most + 1)

  return [
    tool(
      answering(async (input: { query: string; kind?: string; exportedOnly?: boolean }) => {
        const { symbols } = (await ask("/symbols", {
          q: input.query,
          kind: input.kind,
          exported: input.exportedOnly === true ? "true" : undefined,
          limit,
        })) as { symbols: SymbolRow[] }
        return lines(
          symbols.map(
            (s) => `${s.path}:${s.startLine} ${s.exported ? "export " : ""}${s.kind} ${s.name}`,
          ),
          false,
          "no symbol with that name",
        )
      }),
      {
        name: "search_symbols",
        description:
          "Find where a function, class, type or variable is declared, by name or part of a name. Returns path:line for each match. Use this before reading any file.",
        schema: z.object({
          query: z.string().min(1).max(200).describe("Name or part of a name"),
          kind: z.enum(SYMBOL_KINDS).optional(),
          exportedOnly: z.boolean().optional(),
        }),
      },
    ),
    tool(
      answering(async (input: { path: string }) => {
        const { file, symbols } = (await ask("/outline", { path: input.path })) as {
          file: { bytes: number; language: string }
          symbols: SymbolRow[]
        }
        return lines(
          [
            `${input.path} (${file.language}, ${file.bytes} bytes)`,
            ...symbols.map(
              (s) =>
                `${s.startLine}-${s.endLine} ${s.exported ? "export " : ""}${s.kind} ${s.name}`,
            ),
          ],
          false,
          "",
        )
      }),
      {
        name: "file_outline",
        description:
          "List what one file declares, with line ranges, without reading the file. Use it to decide which lines are worth reading.",
        schema: z.object({ path: Path }),
      },
    ),
    tool(
      answering(async (input: { path: string }) => {
        const { edges } = (await ask("/dependencies", { path: input.path })) as { edges: Edge[] }
        return lines(
          edges.map((e) => `${e.kind} ${e.specifier}${e.toPath === null ? "" : ` -> ${e.toPath}`}`),
          false,
          "the file imports nothing",
        )
      }),
      {
        name: "file_dependencies",
        description:
          "List what one file imports. An import that leads to a file of the repository shows that file's path.",
        schema: z.object({ path: Path }),
      },
    ),
    tool(
      answering(async (input: { path: string }) => {
        const { edges, truncated } = (await ask("/dependents", { path: input.path, limit })) as {
          edges: Edge[]
          truncated: boolean
        }
        return lines([...new Set(edges.map((e) => e.path))], truncated, "no file imports it")
      }),
      {
        name: "file_dependents",
        description: "List the files that import one file directly.",
        schema: z.object({ path: Path }),
      },
    ),
    tool(
      answering(async (input: { path: string; depth?: number }) => {
        const { files, truncated } = (await ask("/impact", {
          path: input.path,
          depth: input.depth === undefined ? undefined : String(input.depth),
          limit,
        })) as { files: { path: string; distance: number }[]; truncated: boolean }
        return lines(
          files.map((f) => `${f.distance} ${f.path}`),
          truncated,
          "no file depends on it",
        )
      }),
      {
        name: "change_impact",
        description:
          "List the files a change to one file could affect: those that import it, directly or through other files. Each line starts with the number of imports in between (1 = direct).",
        schema: z.object({ path: Path, depth: z.number().int().min(1).max(6).optional() }),
      },
    ),
    tool(
      answering(async (input: { prefix?: string }) => {
        const { files, next } = (await ask("/files", {
          prefix: input.prefix,
          limit: String(most),
        })) as {
          files: { path: string }[]
          next: string | null
        }
        return lines(
          files.map((f) => f.path),
          next !== null,
          "no file under that path",
        )
      }),
      {
        name: "list_files",
        description: "List indexed files, optionally only those whose path starts with a prefix.",
        schema: z.object({
          prefix: z.string().max(1024).optional().describe("Start of the path, such as src/http/"),
        }),
      },
    ),
  ]
}
