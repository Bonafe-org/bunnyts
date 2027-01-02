/**
 * Indexes one repository into Warren and prints what the run did.
 *
 *   WARREN_URL=http://127.0.0.1:2999 WARREN_TOKEN=wrn_... WARREN_PROJECT_ID=<uuid> \
 *   WARREN_INDEX_NAME=bunnyts WARREN_INDEX_ROOT=/srv/repos/bunnyts bun src/index/main.ts [--full]
 */
import { isAbsolute } from "node:path"
import { z } from "zod"
import { type ComputeBackend, ComputeRegistry } from "../backend.ts"
import { NativeBackend } from "../native/runner.ts"
import { TypeScriptBackend } from "../typescript/backend.ts"
import { IndexClient } from "./client.ts"
import { indexRepository } from "./indexer.ts"

const Config = z.object({
  WARREN_URL: z.url(),
  WARREN_TOKEN: z.string().min(1),
  WARREN_PROJECT_ID: z.uuid(),
  WARREN_INDEX_NAME: z.string().min(1),
  WARREN_INDEX_ROOT: z.string().refine((root) => isAbsolute(root), "must be absolute"),
  /** Globs to leave out, separated by commas. */
  WARREN_INDEX_EXCLUDE: z
    .string()
    .optional()
    .transform((value) => value?.split(",").filter(Boolean) ?? []),
  /** Path of a native compute program. Unset means TypeScript only. */
  WARREN_COMPUTE_NATIVE: z.string().min(1).optional(),
})

const parsed = Config.safeParse(process.env)
if (!parsed.success) {
  // Names only: a value here may be a token.
  const names = [...new Set(parsed.error.issues.map((i) => i.path.join(".")))].join(", ")
  console.error(`invalid configuration: ${names}`)
  process.exit(2)
}
const config = parsed.data
const log = (msg: string): void =>
  console.error(JSON.stringify({ ts: new Date().toISOString(), msg }))

await using native =
  config.WARREN_COMPUTE_NATIVE === undefined
    ? null
    : new NativeBackend({ name: "blood", command: [config.WARREN_COMPUTE_NATIVE] })
const backends: ComputeBackend[] = [...(native === null ? [] : [native]), new TypeScriptBackend()]
const registry = new ComputeRegistry({ backends, roots: [config.WARREN_INDEX_ROOT], onLog: log })
await registry.refresh()

const stop = new AbortController()
process.on("SIGINT", () => stop.abort(new Error("interrupted")))
process.on("SIGTERM", () => stop.abort(new Error("interrupted")))

try {
  const report = await indexRepository({
    client: new IndexClient({
      url: config.WARREN_URL,
      token: config.WARREN_TOKEN,
      projectId: config.WARREN_PROJECT_ID,
    }),
    registry,
    root: config.WARREN_INDEX_ROOT,
    name: config.WARREN_INDEX_NAME,
    exclude: config.WARREN_INDEX_EXCLUDE,
    full: process.argv.includes("--full"),
    signal: stop.signal,
    onLog: log,
  })
  console.log(JSON.stringify(report, null, 2))
} catch (err) {
  // The run stays `building` in Warren; starting again continues it.
  log(`indexing stopped: ${err instanceof Error ? err.message : "unknown error"}`)
  process.exitCode = 1
}
