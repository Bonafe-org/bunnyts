import { z } from "zod"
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
  /** PEM files. Set both to serve HTTPS and WSS directly. */
  WARREN_TLS_CERT_FILE: z.string().min(1).optional(),
  WARREN_TLS_KEY_FILE: z.string().min(1).optional(),
  /**
   * A reverse proxy on the same host terminates TLS and sets `X-Forwarded-For`. The last
   * address in that header is then the client. Never set it without such a proxy: clients
   * could choose their own address and escape the limit on failed logins.
   */
  WARREN_TRUSTED_PROXY: Flag,
})

/** Hosts that never leave this machine. */
export function isLoopback(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "")
  return h === "localhost" || h === "::1" || /^127(\.\d{1,3}){3}$/.test(h)
}

export interface Config {
  /** Contains the database password. */
  readonly databaseUrl: Redacted<string>
  readonly nats: {
    readonly url: string
    readonly user: string
    readonly password: Redacted<string>
    readonly stream: string
    readonly subjectPrefix: string
  }
  readonly http: {
    readonly host: string
    readonly port: number
    readonly tls: { readonly certFile: string; readonly keyFile: string } | undefined
    readonly trustedProxy: boolean
  }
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
  if (problems.length > 0) {
    throw new Error(`invalid Bunny Warren configuration:\n  ${problems.join("\n  ")}`)
  }
  return {
    databaseUrl: Redacted.make(e.WARREN_DATABASE_URL),
    nats: {
      url: e.WARREN_NATS_URL,
      user: e.WARREN_NATS_USER,
      password: Redacted.make(e.WARREN_NATS_PASSWORD),
      stream: e.WARREN_NATS_STREAM,
      subjectPrefix: e.WARREN_SUBJECT_PREFIX,
    },
    http: {
      host: e.WARREN_HTTP_HOST,
      port: e.WARREN_HTTP_PORT,
      tls,
      trustedProxy: e.WARREN_TRUSTED_PROXY,
    },
    bootstrapTokenSha256: e.WARREN_BOOTSTRAP_TOKEN_SHA256,
  }
}
