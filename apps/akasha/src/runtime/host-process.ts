/** Starts the child process in `host.ts`, talks to it, and kills it when it takes too long. */
import { join } from "node:path"
import { AkashaError } from "../errors.ts"
import { childEnvironment } from "./environment.ts"
import type { Envelope, HostMessage, HostReplies, HostRequest } from "./messages.ts"

const HOST = join(import.meta.dir, "host.ts")
const START_TIMEOUT_MS = 20_000

/** The child is gone: it was too slow, or it ended by itself. */
export class HostLost extends Error {
  readonly reason: "timed-out" | "crashed"
  readonly exitCode: number | null
  constructor(reason: "timed-out" | "crashed", exitCode: number | null) {
    super(reason === "timed-out" ? "took too long and was stopped" : `ended with code ${exitCode}`)
    this.name = "HostLost"
    this.reason = reason
    this.exitCode = exitCode
  }
}

type Settle = { resolve(value: unknown): void; reject(error: Error): void }

export class HostProcess implements AsyncDisposable {
  readonly #child: Bun.Subprocess
  readonly #waiting = new Map<number, Settle>()
  readonly #ready = Promise.withResolvers<void>()
  #nextId = 1
  #lost: HostLost | undefined

  constructor() {
    this.#child = Bun.spawn([process.execPath, "run", "--no-env-file", HOST], {
      env: childEnvironment(),
      // Code under test may print. That is neither a result nor Akasha's own output.
      stdio: ["ignore", "ignore", "ignore"],
      serialization: "advanced",
      ipc: (message: HostMessage) => this.#receive(message),
    })
    this.#ready.promise.catch(() => {})
    void this.#child.exited.then((code) => this.#fail(new HostLost("crashed", code)))
  }

  static async start(): Promise<HostProcess> {
    const host = new HostProcess()
    await host.#within(host.#ready.promise, START_TIMEOUT_MS)
    return host
  }

  async request<T extends HostRequest>(
    request: T,
    timeoutMs: number,
  ): Promise<HostReplies[T["type"]]> {
    if (this.#lost !== undefined) throw this.#lost
    const id = this.#nextId++
    const reply = Promise.withResolvers<unknown>()
    this.#waiting.set(id, reply)
    const envelope: Envelope = { id, request }
    try {
      this.#child.send(envelope)
    } catch {
      this.#waiting.delete(id)
      throw new AkashaError("invalid_input", "an argument cannot be sent to another process")
    }
    return (await this.#within(reply.promise, timeoutMs)) as HostReplies[T["type"]]
  }

  async [Symbol.asyncDispose](): Promise<void> {
    this.#child.kill()
    await this.#child.exited
  }

  async #within<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    const timer = setTimeout(() => {
      this.#fail(new HostLost("timed-out", null))
      this.#child.kill()
    }, timeoutMs)
    try {
      return await promise
    } finally {
      clearTimeout(timer)
    }
  }

  #receive(message: HostMessage): void {
    if ("ready" in message) return this.#ready.resolve()
    const waiting = this.#waiting.get(message.id)
    this.#waiting.delete(message.id)
    if (message.ok) waiting?.resolve(message.value)
    else waiting?.reject(new AkashaError("execution_failed", message.message))
  }

  #fail(error: HostLost): void {
    this.#lost ??= error
    this.#ready.reject(this.#lost)
    for (const { reject } of this.#waiting.values()) reject(this.#lost)
    this.#waiting.clear()
  }
}
