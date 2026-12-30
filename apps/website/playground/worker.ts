/** The playground's worker: real core, a project's source, one request at a time. */
import "./shims/install"
import type { RunMessage } from "../lib/playground/protocol"
import { PLAYGROUND_MODULES } from "./modules"
import { createLogSink, createRunner } from "./run"

// Core reports an unhandled error on the global console and answers with a bare 500. Sending
// the global console to the same sink puts that report in the playground's Console tab.
const sink = createLogSink()
Object.assign(console, sink.console)

const run = createRunner(PLAYGROUND_MODULES, sink)

interface WorkerScope {
  onmessage: ((event: MessageEvent<RunMessage>) => void) | null
  postMessage(message: unknown): void
}
const scope = globalThis as unknown as WorkerScope

scope.onmessage = (event) => {
  const { id, project, requests, fresh } = event.data
  void run(project, requests, fresh).then((result) =>
    scope.postMessage({ type: "result", id, ...result }),
  )
}
