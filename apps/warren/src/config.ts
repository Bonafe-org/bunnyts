import { z } from "zod"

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
})

export interface Config {
  readonly databaseUrl: string
  readonly nats: {
    readonly url: string
    readonly user: string
    readonly password: string
    readonly stream: string
    readonly subjectPrefix: string
  }
  readonly http: { readonly host: string; readonly port: number }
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
  return {
    databaseUrl: e.WARREN_DATABASE_URL,
    nats: {
      url: e.WARREN_NATS_URL,
      user: e.WARREN_NATS_USER,
      password: e.WARREN_NATS_PASSWORD,
      stream: e.WARREN_NATS_STREAM,
      subjectPrefix: e.WARREN_SUBJECT_PREFIX,
    },
    http: { host: e.WARREN_HTTP_HOST, port: e.WARREN_HTTP_PORT },
    bootstrapTokenSha256: e.WARREN_BOOTSTRAP_TOKEN_SHA256,
  }
}
