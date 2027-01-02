/**
 * An Akasha worker. Configuration from the environment:
 *   WARREN_WORKER_URL      ws(s):// address of /v1/worker/connect
 *   WARREN_WORKER_TOKEN    this worker's token
 *   WARREN_AKASHA_POLICY   path of the policy file (JSON)
 */
import { Worker } from "bunny-warren/worker"
import { akashaHandlers } from "./handlers.ts"
import { labelsOf, loadPolicy } from "./policy.ts"
import { WarrenTasks } from "./warren.ts"

function required(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === "") throw new Error(`${name} is not set`)
  return value
}
const log = (message: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ ts: new Date().toISOString(), message, ...extra }))

const url = required("WARREN_WORKER_URL")
const policy = loadPolicy(await Bun.file(required("WARREN_AKASHA_POLICY")).json())
const worker = new Worker({
  url,
  token: required("WARREN_WORKER_TOKEN"),
  labels: labelsOf(policy),
  // One at a time: two experiments at once would measure each other.
  slots: 1,
  handlers: akashaHandlers(policy, new WarrenTasks(url)),
  onLog: (message) => log(message),
})
await worker.start()
log("akasha worker connected", { projects: Object.keys(policy.roots) })

const stop = async () => {
  await worker[Symbol.asyncDispose]()
  process.exit(0)
}
process.on("SIGINT", stop)
process.on("SIGTERM", stop)
