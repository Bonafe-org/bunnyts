/**
 * The compute worker process. Connects outward to Warren and runs `compute.*` tasks.
 *
 *   WARREN_WORKER_URL=ws://127.0.0.1:7500/v1/worker/connect \
 *   WARREN_WORKER_TOKEN=wrn_... WARREN_COMPUTE_ROOTS=/srv/repos bun src/main.ts
 */
import { delimiter, isAbsolute } from "node:path"
import { Worker } from "bunny-warren/worker"
import { z } from "zod"
import { type ComputeBackend, ComputeRegistry } from "./backend.ts"
import { NativeBackend } from "./native/runner.ts"
import { TypeScriptBackend } from "./typescript/backend.ts"
import { computeHandlers, computeLabels, INDEX_KIND, INDEX_LABEL, indexHandler } from "./worker.ts"

const Config = z.object({
  WARREN_WORKER_URL: z.string().min(1),
  WARREN_WORKER_TOKEN: z.string().min(1),
  /** Directories requests may read, separated like PATH. Nothing is readable by default. */
  WARREN_COMPUTE_ROOTS: z
    .string()
    .transform((v) => v.split(delimiter).filter(Boolean))
    .refine((roots) => roots.length > 0 && roots.every((r) => isAbsolute(r)), {
      message: "must list at least one absolute directory",
    }),
  /** Path of a native compute program. Unset means TypeScript only. */
  WARREN_COMPUTE_NATIVE: z.string().min(1).optional(),
  WARREN_COMPUTE_NATIVE_NAME: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,31}$/)
    .default("blood"),
  /**
   * Warren's HTTP API, such as `https://warren.example.com`. With it the worker also runs
   * `repository.index` tasks, writing the index with its own token.
   */
  WARREN_URL: z.url().optional(),
  WARREN_WORKER_SLOTS: z.coerce.number().int().min(1).max(64).default(2),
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
  console.log(JSON.stringify({ ts: new Date().toISOString(), msg }))

const native =
  config.WARREN_COMPUTE_NATIVE === undefined
    ? null
    : new NativeBackend({
        name: config.WARREN_COMPUTE_NATIVE_NAME,
        command: [config.WARREN_COMPUTE_NATIVE],
        maxConcurrent: config.WARREN_WORKER_SLOTS,
      })
const backends: ComputeBackend[] = [...(native === null ? [] : [native]), new TypeScriptBackend()]
const registry = new ComputeRegistry({ backends, roots: config.WARREN_COMPUTE_ROOTS, onLog: log })
await registry.refresh()

const indexing =
  config.WARREN_URL === undefined
    ? null
    : indexHandler({
        registry,
        warren: { url: config.WARREN_URL, token: config.WARREN_WORKER_TOKEN },
      })
const worker = new Worker({
  url: config.WARREN_WORKER_URL,
  token: config.WARREN_WORKER_TOKEN,
  labels: [...computeLabels(registry), ...(indexing === null ? [] : [INDEX_LABEL])],
  slots: config.WARREN_WORKER_SLOTS,
  handlers: { ...computeHandlers(registry), ...(indexing !== null && { [INDEX_KIND]: indexing }) },
  onLog: log,
})
await worker.start()
log(`compute worker connected; backends: ${registry.backends().join(", ")}`)

const stop = async (): Promise<void> => {
  await worker[Symbol.asyncDispose]()
  await native?.[Symbol.asyncDispose]()
  process.exit(0)
}
process.on("SIGINT", () => void stop())
process.on("SIGTERM", () => void stop())
