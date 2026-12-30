/**
 * The page's side of the sandbox: a hidden, sandboxed frame that runs a project and answers
 * with what happened. Nothing a project does executes in the page or on the server.
 */
import {
  type FromSandbox,
  type PlaygroundProject,
  type PlaygroundRequest,
  RUN_TIMEOUT_MS,
  type RunResult,
  type ToSandbox,
} from "./protocol"

export const SANDBOX_PATH = "/sandbox"
export const RUNTIME_PATH = "/playground-runtime.js"

export interface Sandbox {
  run(
    project: PlaygroundProject,
    requests: readonly PlaygroundRequest[],
    options?: { readonly fresh?: boolean },
  ): Promise<RunResult>
  /** Stops whatever is running and forgets the loaded app. */
  reset(): void
  dispose(): void
}

function failed(message: string): RunResult {
  return { outcomes: [{ ok: false, error: { phase: "sandbox", message }, logs: [] }], routes: [] }
}

export function createSandbox(): Sandbox {
  const frame = document.createElement("iframe")
  // No `allow-same-origin`: the frame gets an opaque origin and cannot reach this page.
  frame.setAttribute("sandbox", "allow-scripts")
  frame.setAttribute("aria-hidden", "true")
  frame.tabIndex = -1
  frame.hidden = true
  frame.src = SANDBOX_PATH

  const pending = new Map<number, (result: RunResult) => void>()
  let nextId = 1
  let markReady: () => void = () => {}
  const frameReady = new Promise<void>((resolve) => {
    markReady = resolve
  })

  const post = (message: ToSandbox) => frame.contentWindow?.postMessage(message, "*")
  const onMessage = (event: MessageEvent<FromSandbox>) => {
    // An opaque origin cannot be named, so the frame's window is what identifies the sender.
    if (event.source !== frame.contentWindow) return
    if (event.data.type === "ready") {
      markReady()
    } else if (event.data.type === "result") {
      const { id, outcomes, routes } = event.data
      pending.get(id)?.({ outcomes, routes })
      pending.delete(id)
    }
  }
  window.addEventListener("message", onMessage)

  const started: Promise<void> = Promise.all([
    fetch(RUNTIME_PATH).then((response) => {
      if (!response.ok) throw new Error(`The playground runtime answered ${response.status}.`)
      return response.text()
    }),
    new Promise<void>((resolve, reject) => {
      frame.addEventListener("load", () => resolve(), { once: true })
      frame.addEventListener("error", () => reject(new Error("The sandbox did not load.")), {
        once: true,
      })
    }),
  ]).then(([runtime]) => {
    post({ type: "init", runtime })
    return frameReady
  })
  // Reported by `run`; this only keeps an unhandled rejection out of the console.
  started.catch(() => {})
  document.body.append(frame)

  return {
    async run(project, requests, { fresh = false } = {}) {
      try {
        await started
      } catch (error) {
        return failed(error instanceof Error ? error.message : "The sandbox did not start.")
      }
      const id = nextId++
      return new Promise<RunResult>((resolve) => {
        // The frame stops a run itself; this only covers a frame that never answers.
        const watchdog = window.setTimeout(() => {
          pending.delete(id)
          resolve(failed("The sandbox stopped answering. Reset it and try again."))
        }, RUN_TIMEOUT_MS * 2)
        pending.set(id, (result) => {
          window.clearTimeout(watchdog)
          resolve(result)
        })
        post({ type: "run", id, project, requests, fresh })
      })
    },
    reset() {
      post({ type: "reset" })
    },
    dispose() {
      window.removeEventListener("message", onMessage)
      for (const resolve of pending.values()) resolve(failed("The playground was closed."))
      pending.clear()
      frame.remove()
    },
  }
}
