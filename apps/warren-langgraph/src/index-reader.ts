/**
 * Reads Warren's repository index over HTTP for one repository, as whoever `access`
 * says is asking. Shared by the agent tools and by context selection.
 */
import { assertTokenSafeUrl } from "bunny-warren/worker"

export interface IndexedSymbol {
  readonly path: string
  readonly name: string
  readonly kind: string
  readonly exported: boolean
  readonly startLine: number
  readonly endLine: number
}

export interface IndexedEdge {
  readonly path: string
  readonly specifier: string
  readonly kind: string
  readonly toPath: string | null
}

export interface FileOutline {
  readonly file: { readonly path: string; readonly bytes: number; readonly language: string }
  readonly symbols: readonly IndexedSymbol[]
}

/** Who is asking: a token and the project it may read. */
export interface IndexAccess {
  readonly token: string
  readonly projectId: string
}

/** The index could not answer, in words fit to show to whoever asked. */
export class NotAnswered extends Error {
  readonly reason: "no_access" | "not_found" | "closed" | "invalid"

  constructor(reason: NotAnswered["reason"], message: string) {
    super(message)
    this.name = "NotAnswered"
    this.reason = reason
  }
}

export interface IndexReaderOptions {
  /** Base URL of the Warren API. */
  readonly warren: { readonly baseUrl: string }
  /** Name of the repository in the asker's project. */
  readonly repository: string
  /** Called on every request. Undefined means nobody is asking, and the request is refused. */
  readonly access: () => IndexAccess | undefined
}

export interface IndexReader {
  symbols(
    query: string,
    filter?: { kind?: string; exported?: boolean; limit?: number },
  ): Promise<IndexedSymbol[]>
  outline(path: string): Promise<FileOutline>
  dependencies(path: string): Promise<IndexedEdge[]>
  dependents(path: string, limit?: number): Promise<{ edges: IndexedEdge[]; truncated: boolean }>
  impact(
    path: string,
    options?: { depth?: number; limit?: number },
  ): Promise<{ files: { path: string; distance: number }[]; truncated: boolean }>
  /** `contains` keeps paths with that text anywhere in them, ignoring case. */
  files(
    prefix?: string,
    limit?: number,
    contains?: string,
  ): Promise<{ files: { path: string }[]; next: string | null }>
}

export function indexReader(options: IndexReaderOptions): IndexReader {
  assertTokenSafeUrl(options.warren.baseUrl)
  const base = options.warren.baseUrl.replace(/\/$/, "")
  /** Repository id by project: one reader may serve tasks of several projects. */
  const ids = new Map<string, string>()

  async function get(access: IndexAccess, path: string): Promise<unknown> {
    const response = await fetch(`${base}/v1/projects/${access.projectId}/repositories${path}`, {
      headers: { authorization: `Bearer ${access.token}` },
      // A redirect could carry the token to another host.
      redirect: "error",
    })
    const answer = (await response.json().catch(() => null)) as {
      error?: { code?: unknown; message?: unknown }
    } | null
    if (response.ok && answer !== null) return answer
    const code = typeof answer?.error?.code === "string" ? answer.error.code : "unknown"
    if (response.status === 404) throw new NotAnswered("not_found", "not in the index")
    if (response.status === 403) {
      throw new NotAnswered(
        "closed",
        "the repository index is not open to this task (ask an operator)",
      )
    }
    if (response.status === 400 || response.status === 422) {
      const message = typeof answer?.error?.message === "string" ? answer.error.message : code
      throw new NotAnswered("invalid", `invalid request: ${message}`)
    }
    throw new Error(`warren answered ${response.status} ${code}`)
  }

  async function ask<T>(area: string, query: Record<string, string | undefined>): Promise<T> {
    const access = options.access()
    if (access === undefined) {
      throw new NotAnswered("no_access", "this tool only works inside a Warren task")
    }
    let id = ids.get(access.projectId)
    if (id === undefined) {
      const listed = (await get(access, "?limit=500")) as {
        repositories: { id: string; name: string }[]
      }
      id = listed.repositories.find((r) => r.name === options.repository)?.id
      if (id === undefined) {
        throw new NotAnswered("not_found", `no repository named ${options.repository} is indexed`)
      }
      ids.set(access.projectId, id)
    }
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) search.set(key, value)
    }
    return (await get(access, `/${id}${area}?${search}`)) as T
  }

  const count = (limit: number | undefined): string | undefined =>
    limit === undefined ? undefined : String(limit)

  return {
    symbols: async (query, filter = {}) =>
      (
        await ask<{ symbols: IndexedSymbol[] }>("/symbols", {
          q: query,
          kind: filter.kind,
          exported: filter.exported === undefined ? undefined : String(filter.exported),
          limit: count(filter.limit),
        })
      ).symbols,
    outline: (path) => ask<FileOutline>("/outline", { path }),
    dependencies: async (path) =>
      (await ask<{ edges: IndexedEdge[] }>("/dependencies", { path })).edges,
    dependents: (path, limit) => ask("/dependents", { path, limit: count(limit) }),
    impact: (path, o = {}) =>
      ask("/impact", { path, depth: count(o.depth), limit: count(o.limit) }),
    files: (prefix, limit, contains) => ask("/files", { prefix, contains, limit: count(limit) }),
  }
}
