import { z } from "zod"
import { TaskKind } from "./domain/task.ts"
import { Redacted } from "./redacted.ts"

const Flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true")

const Env = z.object({
  WARREN_DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "must be a postgres:// URL"),
  WARREN_NATS_URL: z.string().min(1),
  WARREN_NATS_USER: z.string().min(1),
  WARREN_NATS_PASSWORD: z.string().min(1),
  WARREN_NATS_STREAM: z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .default("WARREN_EVENTS"),
  WARREN_SUBJECT_PREFIX: z
    .string()
    .regex(/^[a-z0-9_-]+$/)
    .default("warren"),
  WARREN_HTTP_HOST: z.string().min(1).default("127.0.0.1"),
  WARREN_HTTP_PORT: z.coerce.number().int().min(1).max(65535).default(7500),
  /** sha256 (hex) of the token for the bootstrap admin actor. Optional. */
  WARREN_BOOTSTRAP_TOKEN_SHA256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  /** CA certificate (PEM) that signed the database server's certificate. */
  WARREN_DATABASE_CA_FILE: z.string().min(1).optional(),
  /** Connect to NATS over TLS. Required when NATS is not on this machine. */
  WARREN_NATS_TLS: Flag,
  /** CA certificate (PEM) for NATS, when it is not signed by a public authority. */
  WARREN_NATS_CA_FILE: z.string().min(1).optional(),
  /** PEM files. Set both to serve HTTPS and WSS directly. */
  WARREN_TLS_CERT_FILE: z.string().min(1).optional(),
  WARREN_TLS_KEY_FILE: z.string().min(1).optional(),
  /**
   * A reverse proxy on the same host terminates TLS and sets `X-Forwarded-For`. The last
   * address in that header is then the client. Never set it without such a proxy: clients
   * could choose their own address and escape the limit on failed logins.
   */
  WARREN_TRUSTED_PROXY: Flag,
  /**
   * Lets the credential of a running task read its project's repository index: paths,
   * symbol names and imports, never file contents. Off by default, because it widens
   * what code run by a worker can see (ADR 0023).
   */
  WARREN_EXECUTION_REPOSITORY_READ: Flag,
  /**
   * Task kinds the credential of a running task may propose, separated by commas. Each
   * such task waits for a person. Empty by default (ADR 0028).
   */
  WARREN_EXECUTION_PROPOSE_KINDS: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(",")
        .map((k) => k.trim())
        .filter((k) => k !== ""),
    )
    .pipe(z.array(TaskKind).max(16)),
  /** Requests accepted from one client address per minute, authenticated or not. */
  WARREN_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(1_000_000).default(1200),
  /**
   * Origins of browser pages allowed to call the API, separated by commas. Empty by
   * default: no page on another origin can read a response. A listed page can do
   * whatever the token typed into it can, so list only pages you would give that token to.
   */
  WARREN_CORS_ORIGINS: z.string().default(""),
  /**
   * `required` (default): people and agents must link a GitHub account, by presenting a
   * token of it, before they can do anything else. `optional`: they may. With
   * `optional` an actor is only what its administrator named it.
   */
  WARREN_GITHUB_IDENTITY: z.enum(["required", "optional"]).default("required"),
  /** Where GitHub's API is. Change it only for GitHub Enterprise Server. */
  WARREN_GITHUB_API_URL: z.string().default("https://api.github.com"),
  /** Base URL of the node that owns the budgets of this node's federated projects. */
  WARREN_UPSTREAM_URL: z
    .string()
    .regex(/^https?:\/\//, "must be an http(s) URL")
    .optional(),
  /** Token of this node's service actor on that node. */
  WARREN_UPSTREAM_TOKEN: z.string().min(1).optional(),
  /** Days events are kept, in the database and on the broker. 0 keeps them forever. */
  WARREN_EVENT_RETENTION_DAYS: z.coerce.number().int().min(0).max(36_500).default(30),
  /** Days identity audit records are kept. 0 keeps them forever. */
  WARREN_AUDIT_RETENTION_DAYS: z.coerce.number().int().min(0).max(36_500).default(30),
})

function hostAndMode(url: string): { host: string; sslmode: string | null } | null {
  try {
    const u = new URL(url)
    return { host: u.hostname, sslmode: u.searchParams.get("sslmode") }
  } catch {
    return null
  }
}

/** Hosts that never leave this machine. */
export function isLoopback(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "")
  return h === "localhost" || h === "::1" || /^127(\.\d{1,3}){3}$/.test(h)
}

/** Origins one deployment may list. A panel or two, not a directory. */
export const MAX_CORS_ORIGINS = 16

/**
 * Why `value` cannot be listed as an origin, or null when it can. An origin is listed
 * exactly as the browser sends it: scheme, host and port, nothing after.
 */
export function corsOriginProblem(value: string): string | null {
  if (value === "*") return "every origin cannot be allowed; list each one"
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return "not an origin such as https://docs.example"
  }
  if (url.origin !== value) return "must be scheme, host and port only, in lower case"
  // A browser never sends a pattern as its origin, so one would only look like a rule.
  if (url.hostname.includes("*")) return "must name one host; patterns are not supported"
  if (url.protocol === "https:") return null
  // A page served without TLS can be rewritten on the way, and would then hold the token.
  if (url.protocol === "http:" && isLoopback(url.hostname)) return null
  return "must be https unless it is this machine"
}

export interface Config {
  /** GitHub identity of people and agents (ADR 0027). */
  readonly github: { readonly required: boolean; readonly apiUrl: string }
  /** Contains the database password. */
  readonly databaseUrl: Redacted<string>
  readonly databaseCaFile: string | undefined
  readonly nats: {
    readonly url: string
    readonly user: string
    readonly password: Redacted<string>
    /** Present when the connection must use TLS. */
    readonly tls: { readonly caFile: string | undefined } | undefined
    readonly stream: string
    readonly subjectPrefix: string
  }
  readonly http: {
    readonly host: string
    readonly port: number
    readonly tls: { readonly certFile: string; readonly keyFile: string } | undefined
    readonly trustedProxy: boolean
    readonly ratePerMinute: number
    readonly executionRepositoryRead: boolean
    readonly executionProposeKinds: readonly string[]
    /** Origins of browser pages that may read responses. Empty: none. */
    readonly corsOrigins: readonly string[]
  }
  /** Present when this node defers budgets to another one. */
  readonly upstream: { readonly url: string; readonly token: Redacted<string> } | undefined
  /** Days of history kept; 0 means forever. */
  readonly retention: { readonly eventDays: number; readonly auditDays: number }
  readonly bootstrapTokenSha256: string | undefined
}

/** Reads configuration from the environment. Throws, naming every bad variable but no value. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = Env.safeParse(env)
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`)
    throw new Error(`invalid Bunny Warren configuration:\n  ${problems.join("\n  ")}`)
  }
  const e = parsed.data
  const problems: string[] = []
  if ((e.WARREN_TLS_CERT_FILE === undefined) !== (e.WARREN_TLS_KEY_FILE === undefined)) {
    problems.push("WARREN_TLS_CERT_FILE and WARREN_TLS_KEY_FILE: set both or neither")
  }
  const tls =
    e.WARREN_TLS_CERT_FILE !== undefined && e.WARREN_TLS_KEY_FILE !== undefined
      ? { certFile: e.WARREN_TLS_CERT_FILE, keyFile: e.WARREN_TLS_KEY_FILE }
      : undefined
  // Tokens travel in a header. Off this machine they must be encrypted in transit.
  if (!isLoopback(e.WARREN_HTTP_HOST) && tls === undefined) {
    problems.push(
      "WARREN_HTTP_HOST: a non-loopback address needs WARREN_TLS_CERT_FILE and WARREN_TLS_KEY_FILE",
    )
  }
  if (e.WARREN_TRUSTED_PROXY && !isLoopback(e.WARREN_HTTP_HOST)) {
    problems.push("WARREN_TRUSTED_PROXY: only with a loopback WARREN_HTTP_HOST")
  }
  // The same holds for the passwords Warren sends to PostgreSQL and NATS. Encryption
  // without checking the server's certificate would hand them to an impostor, so
  // `sslmode=require` is not enough off this machine.
  const db = hostAndMode(e.WARREN_DATABASE_URL)
  if (db === null) {
    problems.push("WARREN_DATABASE_URL: not a valid URL")
  } else if (
    !isLoopback(db.host) &&
    e.WARREN_DATABASE_CA_FILE === undefined &&
    db.sslmode !== "verify-full" &&
    db.sslmode !== "verify-ca"
  ) {
    problems.push(
      "WARREN_DATABASE_URL: a non-loopback host needs WARREN_DATABASE_CA_FILE or sslmode=verify-full",
    )
  }
  const natsTls = e.WARREN_NATS_TLS || e.WARREN_NATS_CA_FILE !== undefined
  const nats = hostAndMode(
    e.WARREN_NATS_URL.includes("://") ? e.WARREN_NATS_URL : `nats://${e.WARREN_NATS_URL}`,
  )
  if (nats === null) {
    problems.push("WARREN_NATS_URL: not a valid URL")
  } else if (!isLoopback(nats.host) && !natsTls) {
    problems.push("WARREN_NATS_URL: a non-loopback host needs WARREN_NATS_TLS=true")
  }
  if ((e.WARREN_UPSTREAM_URL === undefined) !== (e.WARREN_UPSTREAM_TOKEN === undefined)) {
    problems.push("WARREN_UPSTREAM_URL and WARREN_UPSTREAM_TOKEN: set both or neither")
  }
  // This node's token travels to the upstream in a header.
  const upstreamUrl =
    e.WARREN_UPSTREAM_URL === undefined ? null : hostAndMode(e.WARREN_UPSTREAM_URL)
  if (
    e.WARREN_UPSTREAM_URL !== undefined &&
    (upstreamUrl === null ||
      (!isLoopback(upstreamUrl.host) && !e.WARREN_UPSTREAM_URL.startsWith("https://")))
  ) {
    problems.push("WARREN_UPSTREAM_URL: a non-loopback host needs https")
  }
  const corsOrigins = [
    ...new Set(
      e.WARREN_CORS_ORIGINS.split(",")
        .map((o) => o.trim())
        .filter((o) => o !== ""),
    ),
  ]
  if (corsOrigins.length > MAX_CORS_ORIGINS) {
    problems.push(`WARREN_CORS_ORIGINS: at most ${MAX_CORS_ORIGINS} origins`)
  }
  // The position, not the value: an origin could have been pasted with credentials in it.
  corsOrigins.forEach((origin, i) => {
    const problem = corsOriginProblem(origin)
    if (problem !== null) problems.push(`WARREN_CORS_ORIGINS: entry ${i + 1} ${problem}`)
  })
  // GitHub tokens are sent there: it gets the same rule as a page that handles a token.
  const githubProblem = corsOriginProblem(
    URL.canParse(e.WARREN_GITHUB_API_URL) ? new URL(e.WARREN_GITHUB_API_URL).origin : "",
  )
  if (githubProblem !== null) problems.push(`WARREN_GITHUB_API_URL: ${githubProblem}`)
  if (problems.length > 0) {
    throw new Error(`invalid Bunny Warren configuration:\n  ${problems.join("\n  ")}`)
  }
  return {
    databaseUrl: Redacted.make(e.WARREN_DATABASE_URL),
    databaseCaFile: e.WARREN_DATABASE_CA_FILE,
    nats: {
      url: e.WARREN_NATS_URL,
      user: e.WARREN_NATS_USER,
      password: Redacted.make(e.WARREN_NATS_PASSWORD),
      tls: natsTls ? { caFile: e.WARREN_NATS_CA_FILE } : undefined,
      stream: e.WARREN_NATS_STREAM,
      subjectPrefix: e.WARREN_SUBJECT_PREFIX,
    },
    http: {
      host: e.WARREN_HTTP_HOST,
      port: e.WARREN_HTTP_PORT,
      tls,
      trustedProxy: e.WARREN_TRUSTED_PROXY,
      ratePerMinute: e.WARREN_RATE_LIMIT_PER_MINUTE,
      executionRepositoryRead: e.WARREN_EXECUTION_REPOSITORY_READ,
      executionProposeKinds: e.WARREN_EXECUTION_PROPOSE_KINDS,
      corsOrigins,
    },
    upstream:
      e.WARREN_UPSTREAM_URL !== undefined && e.WARREN_UPSTREAM_TOKEN !== undefined
        ? { url: e.WARREN_UPSTREAM_URL, token: Redacted.make(e.WARREN_UPSTREAM_TOKEN) }
        : undefined,
    retention: {
      eventDays: e.WARREN_EVENT_RETENTION_DAYS,
      auditDays: e.WARREN_AUDIT_RETENTION_DAYS,
    },
    github: { required: e.WARREN_GITHUB_IDENTITY === "required", apiUrl: e.WARREN_GITHUB_API_URL },
    bootstrapTokenSha256: e.WARREN_BOOTSTRAP_TOKEN_SHA256,
  }
}
