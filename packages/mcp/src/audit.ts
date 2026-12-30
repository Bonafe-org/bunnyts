/**
 * Audit — list the MCP-exposed surface and whether each tool requires auth.
 */

import { type BunnyApp, type Route, toMCPManifest } from "@bunnyts/core"

export interface AuditReport {
  readonly exposedCount: number
  readonly total: number
  readonly tools: readonly {
    readonly name: string
    readonly description: string
    readonly method: string
    readonly path: string
    readonly requiresAuth: boolean
  }[]
  /** Tools that can change data and have no auth the audit recognises. */
  readonly unauthenticatedMutations: readonly string[]
}

const AUTH_MIDDLEWARE_TAGS: readonly string[] = [
  "@bunnyts/auth",
  "@bunnyts/auth-jwt",
  "@bunnyts/api-key",
  "@bunnyts/basic-auth",
]
const READ_ONLY_METHODS: readonly string[] = ["GET", "HEAD", "OPTIONS"]

// The sets are built on first use, not when the module is loaded.
let authMiddleware: ReadonlySet<string> | undefined
let readOnly: ReadonlySet<string> | undefined
const isAuthTag = (tag: string): boolean =>
  (authMiddleware ??= new Set(AUTH_MIDDLEWARE_TAGS)).has(tag)
const isReadOnly = (method: string): boolean =>
  (readOnly ??= new Set(READ_ONLY_METHODS)).has(method)

/** Custom auth middleware can't be recognised, so its routes declare `meta: { auth: true }`. */
function requiresAuth(route: Route): boolean {
  return (
    (route.meta as { auth?: unknown }).auth === true || (route.middlewareTags ?? []).some(isAuthTag)
  )
}

export function auditMcp(app: BunnyApp): AuditReport {
  const manifest = toMCPManifest(app)
  const byPath = new Map(app.routeList.map((r) => [`${r.method} ${r.path}`, r]))
  const tools = manifest.tools.map((t) => {
    const route = byPath.get(`${t.method} ${t.path}`)
    return {
      name: t.name,
      description: t.description,
      method: t.method,
      path: t.path,
      requiresAuth: route !== undefined && requiresAuth(route),
    }
  })
  return {
    exposedCount: tools.length,
    total: app.routeList.filter((r) => !r.meta.internal).length,
    tools,
    unauthenticatedMutations: tools
      .filter((t) => !t.requiresAuth && !isReadOnly(t.method))
      .map((t) => t.name),
  }
}

export function formatAuditHuman(report: AuditReport): string {
  const lines: string[] = []
  lines.push(`MCP surface: ${report.exposedCount}/${report.total} routes exposed\n`)
  for (const t of report.tools) {
    const auth = t.requiresAuth ? " [auth]" : isReadOnly(t.method) ? "" : " [no auth]"
    lines.push(`  ${t.method.padEnd(6)} ${t.path}${auth}`)
    lines.push(`    ${t.description}`)
  }
  if (report.unauthenticatedMutations.length > 0) {
    lines.push(
      `\nWarning: ${report.unauthenticatedMutations.length} tool(s) can change data without auth: ${report.unauthenticatedMutations.join(", ")}`,
      "Add auth middleware, or set `meta: { auth: true }` if yours isn't a BunnyTS component.",
    )
  }
  return lines.join("\n")
}
