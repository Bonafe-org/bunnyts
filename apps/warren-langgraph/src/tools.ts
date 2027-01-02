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
import { reveal } from "bunny-warren/worker"
import { z } from "zod"
import { type ContentSearch, selectContext } from "./context.ts"
import { currentExecution } from "./execution.ts"
import { indexReader, NotAnswered } from "./index-reader.ts"

export interface RepositoryToolsOptions {
  /** Base URL of the Warren API. */
  readonly warren: { readonly baseUrl: string }
  /** Name of the repository in the task's project. */
  readonly repository: string
  /** Most lines one answer may hold. Default 40, at most 200. */
  readonly maxResults?: number
  /** Estimated tokens `find_relevant_files` may answer with. Default 1500. */
  readonly contextTokens?: number
  /**
   * Lets `find_relevant_files` look inside files for words that are in no name and no
   * path. The worker must have the repository's files to offer this.
   */
  readonly content?: ContentSearch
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

export function repositoryTools(options: RepositoryToolsOptions) {
  const reader = indexReader({
    warren: options.warren,
    repository: options.repository,
    access: () => {
      const execution = currentExecution()
      return execution === undefined
        ? undefined
        : { token: reveal(execution.credential), projectId: execution.projectId }
    },
  })
  const most = Math.min(200, Math.max(1, Math.trunc(options.maxResults ?? 40)))
  const contextTokens = Math.min(20_000, Math.max(200, Math.trunc(options.contextTokens ?? 1500)))

  /** Runs one question; what the agent cannot fix by itself is thrown, the rest is told. */
  const answering =
    <I>(work: (input: I) => Promise<string>) =>
    async (input: I): Promise<string> => {
      try {
        return await work(input)
      } catch (err) {
        if (err instanceof NotAnswered) return err.message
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

  return [
    tool(
      answering(async (input: { question: string }) => {
        const selection = await selectContext(reader, {
          query: input.question,
          budget: { maxInputTokens: contextTokens },
          ...(options.content !== undefined && { content: options.content }),
        })
        return selection.text === "" ? "nothing in the index matches the question" : selection.text
      }),
      {
        name: "find_relevant_files",
        description:
          "Given a question or task in plain words, list the files most likely to matter, each with why it was chosen and what it declares (with line ranges). Start here when you do not know where to look.",
        schema: z.object({ question: z.string().min(1).max(2000) }),
      },
    ),
    tool(
      answering(async (input: { query: string; kind?: string; exportedOnly?: boolean }) => {
        const symbols = await reader.symbols(input.query, {
          ...(input.kind !== undefined && { kind: input.kind }),
          ...(input.exportedOnly === true && { exported: true }),
          limit: most + 1,
        })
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
        const { file, symbols } = await reader.outline(input.path)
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
        const edges = await reader.dependencies(input.path)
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
        const { edges, truncated } = await reader.dependents(input.path, most + 1)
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
        const { files, truncated } = await reader.impact(input.path, {
          ...(input.depth !== undefined && { depth: input.depth }),
          limit: most + 1,
        })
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
        const { files, next } = await reader.files(input.prefix, most)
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
