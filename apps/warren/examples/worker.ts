/**
 * A minimal worker process. It connects outward to the control plane, so the machine
 * needs no open port.
 *
 *   WARREN_WORKER_URL=ws://127.0.0.1:2999/v1/worker/connect \
 *   WARREN_WORKER_TOKEN=wrn_... bun examples/worker.ts
 *
 * Handlers here are deliberately harmless. A handler that runs commands or touches the
 * file system needs the isolation work described in docs/architecture.md first.
 */
import { Worker } from "../src/workers/client.ts"

const url = process.env["WARREN_WORKER_URL"]
const token = process.env["WARREN_WORKER_TOKEN"]
if (url === undefined || token === undefined) {
  console.error("set WARREN_WORKER_URL and WARREN_WORKER_TOKEN")
  process.exit(2)
}

const worker = new Worker({
  url,
  token,
  labels: (process.env["WARREN_WORKER_LABELS"] ?? "").split(",").filter(Boolean),
  slots: Number(process.env["WARREN_WORKER_SLOTS"] ?? 1),
  onLog: (m) => console.log(JSON.stringify({ ts: new Date().toISOString(), msg: m })),
  handlers: {
    /** Returns its input. */
    echo: async ({ task }) => ({ echoed: task.input }),
    /** Waits `input.ms` milliseconds, reporting progress; stops at once when cancelled. */
    sleep: async ({ task, signal, progress }) => {
      const total = Math.min(Number(task.input["ms"] ?? 1000), 600_000)
      const step = Math.max(50, total / 10)
      for (let waited = 0; waited < total; waited += step) {
        signal.throwIfAborted()
        await Bun.sleep(Math.min(step, total - waited))
        progress({ percent: Math.round((Math.min(waited + step, total) / total) * 100) })
      }
      return { sleptMs: total }
    },
  },
})

await worker.start()
console.log(JSON.stringify({ ts: new Date().toISOString(), msg: "worker connected" }))
const stop = (): void => void worker[Symbol.asyncDispose]().then(() => process.exit(0))
process.on("SIGINT", stop)
process.on("SIGTERM", stop)
