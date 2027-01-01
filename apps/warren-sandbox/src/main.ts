/**
 * A sandbox worker. Configuration from the environment:
 *   WARREN_WORKER_URL       ws(s):// address of /v1/worker/connect
 *   WARREN_WORKER_TOKEN     this worker's token
 *   WARREN_SANDBOX_POLICY   path of the policy file (JSON)
 *   WARREN_SANDBOX_OWNER    name for this worker's containers (default: host name)
 *   WARREN_SANDBOX_SLOTS    executions at once (default 1)
 *   WARREN_SANDBOX_DOCKER   the docker program (default: docker)
 */
import { hostname } from "node:os"
import { Worker } from "bunny-warren/worker"
import { hasImage, hasIsolation, sweep } from "./docker.ts"
import { sandboxHandler, sandboxLabels } from "./handler.ts"
import { loadPolicy, SANDBOX_KIND } from "./policy.ts"

function required(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === "") throw new Error(`${name} is not set`)
  return value
}
const log = (message: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ ts: new Date().toISOString(), message, ...extra }))

const owner = (process.env["WARREN_SANDBOX_OWNER"] ?? hostname()).toLowerCase()
if (!/^[a-z0-9][a-z0-9._-]{0,62}$/.test(owner))
  throw new Error("WARREN_SANDBOX_OWNER is not a simple name")
const slots = Number(process.env["WARREN_SANDBOX_SLOTS"] ?? 1)
if (!Number.isInteger(slots) || slots < 1 || slots > 64)
  throw new Error("WARREN_SANDBOX_SLOTS must be 1 to 64")

const policy = loadPolicy(await Bun.file(required("WARREN_SANDBOX_POLICY")).json())
const engine = { bin: process.env["WARREN_SANDBOX_DOCKER"] ?? "docker", owner }

// Fail before taking work, not on the first task.
for (const [name, profile] of Object.entries(policy.profiles)) {
  if (!(await hasImage(engine, profile.image))) {
    throw new Error(
      `profile ${name}: the engine is unreachable or the image is not present. Pull it first; this worker never pulls.`,
    )
  }
  if (!(await hasIsolation(engine, profile.isolation))) {
    throw new Error(
      `profile ${name}: the engine has no runtime for isolation ${profile.isolation}. Install it; this worker never falls back to a weaker one.`,
    )
  }
}
const swept = await sweep(engine)
if (swept > 0) log("removed containers left by an earlier run", { count: swept })

const worker = new Worker({
  url: required("WARREN_WORKER_URL"),
  token: required("WARREN_WORKER_TOKEN"),
  labels: sandboxLabels(policy),
  slots,
  handlers: { [SANDBOX_KIND]: sandboxHandler(engine, policy) },
  onLog: (message) => log(message),
})
await worker.start()
log("sandbox worker connected", { owner, profiles: Object.keys(policy.profiles) })

const stop = async () => {
  await worker[Symbol.asyncDispose]()
  process.exit(0)
}
process.on("SIGINT", stop)
process.on("SIGTERM", stop)
