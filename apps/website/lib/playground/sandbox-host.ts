/**
 * The document loaded into the playground's frame, and the policy it is served with.
 *
 * The frame is where untrusted code runs, so three things hold whatever embeds it:
 * - `sandbox allow-scripts` in the policy gives the document an opaque origin, even when the
 *   URL is opened directly: no cookies, no storage, no access to the site.
 * - `default-src 'none'` leaves it, and the worker it starts, with no network at all.
 * - The script refuses to run when it finds itself with a real origin anyway.
 */
import { RUN_TIMEOUT_MS } from "./protocol"

const HOST_SCRIPT = `(() => {
  // With a real origin, code posted to this page would run as the site. Never allow that.
  if (self.origin !== "null" || window.parent === window) return

  const TIMEOUT_MS = ${RUN_TIMEOUT_MS}
  const queue = []
  let workerUrl = null
  let worker = null
  let current = null
  let timer = 0

  const reply = (message) => window.parent.postMessage(message, "*")
  const stopWorker = () => {
    if (worker) worker.terminate()
    worker = null
  }
  const finish = (result) => {
    clearTimeout(timer)
    const id = current.id
    current = null
    reply({ type: "result", id, outcomes: result.outcomes, routes: result.routes })
    next()
  }
  // A failed run takes the worker with it: its state can no longer be trusted.
  const fail = (phase, message) => {
    stopWorker()
    finish({ outcomes: [{ ok: false, error: { phase, message }, logs: [] }], routes: [] })
  }
  const next = () => {
    if (current || queue.length === 0) return
    current = queue.shift()
    if (!worker) {
      worker = new Worker(workerUrl)
      worker.onmessage = (event) => {
        if (current && event.data.id === current.id) finish(event.data)
      }
      worker.onerror = (event) => {
        event.preventDefault()
        if (current) fail("sandbox", event.message || "The sandbox worker failed.")
      }
    }
    timer = setTimeout(
      () => fail("timeout", "Stopped after " + TIMEOUT_MS / 1000 + " seconds. Is there a loop that never ends, or a promise that never settles?"),
      TIMEOUT_MS,
    )
    worker.postMessage(current)
  }

  addEventListener("message", (event) => {
    if (event.source !== window.parent) return
    const message = event.data
    if (message.type === "init") {
      workerUrl = URL.createObjectURL(new Blob([message.runtime], { type: "text/javascript" }))
      reply({ type: "ready" })
    } else if (message.type === "run" && workerUrl) {
      queue.push(message)
      next()
    } else if (message.type === "reset") {
      queue.length = 0
      if (current) fail("sandbox", "Stopped.")
      else stopWorker()
    }
  })
})()`

export const SANDBOX_HOST_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>BunnyTS playground sandbox</title>
</head>
<body>
<script>${HOST_SCRIPT}</script>
</body>
</html>
`

/** The policy for the frame. The inline script is allowed by its hash, not by `unsafe-inline`. */
export async function sandboxContentSecurityPolicy(): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(HOST_SCRIPT))
  const hash = btoa(String.fromCharCode(...new Uint8Array(digest)))
  return [
    "sandbox allow-scripts",
    "default-src 'none'",
    // `unsafe-eval` is what lets the worker evaluate the project; `blob:` is the worker itself.
    `script-src 'sha256-${hash}' 'unsafe-eval' blob:`,
    "worker-src blob:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
  ].join("; ")
}
