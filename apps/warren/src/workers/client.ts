/**
 * Worker side of the protocol: connects outward, registers, keeps leases alive, runs
 * handlers, reports results, and reconciles after a reconnect. No inbound port needed.
 */
import { Redacted, reveal } from "../redacted.ts"
import { pack, unpack } from "msgpackr"
import {
  type Assignment,
  CLOSE,
  type LeaseRef,
  MAX_FRAME_BYTES,
  type ServerFrame,
  WORKER_PROTOCOL,
  WORKER_SUBPROTOCOL,
  type WorkerFrame,
} from "../domain/worker-protocol.ts"

export interface TaskContext {
  readonly task: Assignment["task"]
  /** Which attempt at the task this is, starting at 1. Changes on every new lease. */
  readonly attempt: number
  /** Aborted when the task is cancelled or the lease is lost. Stop promptly. */
  readonly signal: AbortSignal
  /**
   * Token for calling Warren on behalf of this execution. It reaches only the task's
   * project (usage, reservations, pacing) and stops working when the lease ends. It
   * cannot be printed; pass it to `reveal` where the request is made.
   */
  readonly credential: Redacted<string>
  progress(update: { message?: string; percent?: number }): void
}

/**
 * Refuses a Warren URL that would send the token unencrypted across a network. Plain
 * `http:` and `ws:` are accepted for loopback hosts only.
 */
export function assertTokenSafeUrl(url: string): void {
  const u = new URL(url)
  if (u.username !== "" || u.password !== "") {
    throw new Error("the Warren URL must not carry credentials")
  }
  if (u.protocol === "https:" || u.protocol === "wss:") return
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "")
  const loopback = host === "localhost" || host === "::1" || /^127(\.\d{1,3}){3}$/.test(host)
  if ((u.protocol === "http:" || u.protocol === "ws:") && loopback) return
  throw new Error(`refusing to send a token to ${u.protocol}//${u.host}: use TLS`)
}

export { Redacted, reveal }

export type TaskHandler = (ctx: TaskContext) => Promise<Record<string, unknown>>

/** Throw this from a handler to fail the task without another attempt. */
export class PermanentFailure extends Error {}

export interface WorkerOptions {
  /** `ws://` or `wss://` URL of `/v1/worker/connect`. */
  readonly url: string
  readonly token: string
  readonly labels?: readonly string[]
  readonly slots?: number
  /** Task kind to handler. A task of an unknown kind fails permanently. */
  readonly handlers: Readonly<Record<string, TaskHandler>>
  readonly onLog?: (message: string) => void
  /** First reconnect delay; doubles up to 15 s, with jitter. */
  readonly reconnectMs?: number
}

interface Running {
  readonly ref: LeaseRef
  readonly abort: AbortController
  /** Why the handler was told to stop, if it was. */
  stop: "cancel" | "lost" | null
}

type Reportable = Extract<WorkerFrame, { seq: number }>
type Unsent<T> = T extends unknown ? Omit<T, "seq"> : never

const MAX_BACKOFF_MS = 15_000

export class Worker implements AsyncDisposable {
  readonly #o: WorkerOptions
  readonly #running = new Map<string, Running>()
  /** Final reports not yet acknowledged. Resent after every reconnect. */
  readonly #unacked = new Map<number, Reportable>()
  #socket: WebSocket | null = null
  #seq = 0
  #stopped = false
  #heartbeat: ReturnType<typeof setInterval> | null = null
  #attempt = 0
  #reconnect: ReturnType<typeof setTimeout> | null = null
  #connected: (() => void) | null = null

  constructor(options: WorkerOptions) {
    assertTokenSafeUrl(options.url)
    this.#o = options
  }

  /** Connects and keeps reconnecting until disposed. Resolves on the first welcome. */
  start(): Promise<void> {
    const first = new Promise<void>((resolve) => (this.#connected = resolve))
    this.#connect()
    return first
  }

  /** Leases currently being worked on. */
  get active(): number {
    return this.#running.size
  }

  /** Drops the connection without stopping work, as a network failure would. For tests. */
  dropConnection(): void {
    this.#socket?.close()
  }

  async [Symbol.asyncDispose](): Promise<void> {
    this.#stopped = true
    if (this.#reconnect !== null) clearTimeout(this.#reconnect)
    if (this.#heartbeat !== null) clearInterval(this.#heartbeat)
    for (const r of this.#running.values()) {
      r.stop = "lost"
      r.abort.abort()
    }
    this.#socket?.close()
  }

  /**
   * Leases this worker still has a claim on: those running, and those finished whose
   * final report has not been acknowledged. Leaving the second group out of a hello
   * would make the control plane requeue a task that is already done.
   */
  #held(): LeaseRef[] {
    const refs = new Map<string, LeaseRef>()
    for (const r of this.#running.values()) refs.set(r.ref.leaseId, r.ref)
    for (const f of this.#unacked.values()) {
      refs.set(f.leaseId, { leaseId: f.leaseId, fencing: f.fencing })
    }
    return [...refs.values()]
  }

  #log(message: string): void {
    this.#o.onLog?.(message)
  }

  #connect(): void {
    if (this.#stopped) return
    // Bun extension: headers on the WebSocket upgrade request.
    const socket = new WebSocket(this.#o.url, {
      headers: { authorization: `Bearer ${this.#o.token}` },
      protocols: [WORKER_SUBPROTOCOL],
    } as unknown as string[])
    socket.binaryType = "arraybuffer"
    this.#socket = socket

    socket.onopen = () => {
      this.#attempt = 0
      this.#send({
        t: "hello",
        protocol: WORKER_PROTOCOL,
        labels: [...(this.#o.labels ?? [])],
        slots: this.#o.slots ?? 1,
        leases: this.#held(),
      })
    }
    socket.onmessage = (ev) => {
      try {
        this.#receive(unpack(new Uint8Array(ev.data as ArrayBuffer)) as ServerFrame)
      } catch (err) {
        this.#log(`bad frame from server: ${(err as Error).message}`)
      }
    }
    socket.onclose = (ev) => {
      if (this.#heartbeat !== null) clearInterval(this.#heartbeat)
      this.#heartbeat = null
      if (this.#socket === socket) this.#socket = null
      if (this.#stopped) return
      if (ev.code === CLOSE.replaced) {
        // Another process is using this worker's identity. Fighting it would make both
        // reconnect forever, so this one stands down.
        this.#log("replaced by another connection with the same identity; stopping")
        void this[Symbol.asyncDispose]()
        return
      }
      if (ev.code === CLOSE.unauthorized) {
        // The token no longer works. Retrying would only look like credential guessing.
        this.#log("credential revoked; stopping")
        void this[Symbol.asyncDispose]()
        return
      }
      const base = Math.min((this.#o.reconnectMs ?? 500) * 2 ** this.#attempt++, MAX_BACKOFF_MS)
      const delay = base / 2 + Math.random() * (base / 2)
      this.#log(`disconnected (${ev.code}); reconnecting in ${Math.round(delay)} ms`)
      this.#reconnect = setTimeout(() => this.#connect(), delay)
    }
    socket.onerror = () => {
      /* onclose follows */
    }
  }

  #send(frame: WorkerFrame): void {
    const socket = this.#socket
    if (socket === null || socket.readyState !== WebSocket.OPEN) return
    const data = pack(frame)
    if (data.byteLength > MAX_FRAME_BYTES) {
      this.#log(`frame ${frame.t} too large; dropped`)
      return
    }
    socket.send(data as unknown as ArrayBuffer)
  }

  /** Sends a lease report. Final ones are kept until acknowledged. */
  #report(frame: Unsent<Reportable>, final: boolean): void {
    let full = { ...frame, seq: ++this.#seq } as Reportable
    if (full.t === "complete" && pack(full).byteLength > MAX_FRAME_BYTES) {
      // A frame over the limit is never sent, so a result that large would leave the
      // task running for ever while this worker kept renewing its lease.
      this.#log(`result of lease ${full.leaseId} too large; failing the task`)
      full = {
        t: "fail",
        seq: full.seq,
        leaseId: full.leaseId,
        fencing: full.fencing,
        error: `result exceeds the ${MAX_FRAME_BYTES}-byte frame limit`,
        retryable: false,
      }
    }
    if (final) this.#unacked.set(full.seq, full)
    this.#send(full)
  }

  #receive(frame: ServerFrame): void {
    switch (frame.t) {
      case "welcome": {
        for (const leaseId of frame.abort) this.#lose(leaseId)
        // Anything running that the server did not confirm is no longer ours either.
        const keep = new Set(frame.keep)
        for (const leaseId of this.#running.keys()) if (!keep.has(leaseId)) this.#lose(leaseId)
        this.#heartbeat = setInterval(
          () => this.#send({ t: "heartbeat", leases: this.#held().map((r) => r.leaseId) }),
          frame.heartbeatMs,
        )
        for (const pending of this.#unacked.values()) this.#send(pending)
        this.#connected?.()
        this.#connected = null
        break
      }
      case "assign":
        this.#run(frame)
        break
      case "cancel": {
        const r = this.#running.get(frame.leaseId)
        if (r !== undefined && r.stop === null) {
          r.stop = "cancel"
          r.abort.abort()
        }
        break
      }
      case "heartbeat_ack":
        for (const leaseId of frame.abort) this.#lose(leaseId)
        break
      case "ack":
        this.#unacked.delete(frame.seq)
        if (!frame.ok) this.#log(`report ${frame.seq} refused: ${frame.reason}`)
        break
    }
  }

  /** The lease is gone: stop the handler and report nothing about it. */
  #lose(leaseId: string): void {
    const r = this.#running.get(leaseId)
    if (r === undefined) return
    r.stop = "lost"
    r.abort.abort()
    this.#running.delete(leaseId)
    for (const [seq, f] of this.#unacked) if (f.leaseId === leaseId) this.#unacked.delete(seq)
  }

  #run(a: Assignment): void {
    if (this.#running.has(a.leaseId)) return // assignment repeated
    const ref = { leaseId: a.leaseId, fencing: a.fencing }
    const running: Running = { ref, abort: new AbortController(), stop: null }
    this.#running.set(a.leaseId, running)
    this.#report({ t: "started", ...ref }, false)

    const handler = this.#o.handlers[a.task.kind]
    const work =
      handler === undefined
        ? Promise.reject(new PermanentFailure(`no handler for task kind ${a.task.kind}`))
        : (async () =>
            handler({
              task: a.task,
              attempt: a.fencing,
              signal: running.abort.signal,
              credential: Redacted.make(a.credential),
              progress: (u) => {
                if (running.stop === null) this.#report({ t: "progress", ...ref, ...u }, false)
              },
            }))()

    work
      .then(
        (result) => {
          if (running.stop === "lost") return
          if (running.stop === "cancel") this.#report({ t: "cancelled", ...ref }, true)
          else this.#report({ t: "complete", ...ref, result }, true)
        },
        (err: unknown) => {
          if (running.stop === "lost") return
          if (running.stop === "cancel") {
            this.#report({ t: "cancelled", ...ref }, true)
            return
          }
          const message = err instanceof Error ? err.message : "task failed"
          this.#report(
            {
              t: "fail",
              ...ref,
              error: message.slice(0, 2000),
              retryable: !(err instanceof PermanentFailure),
            },
            true,
          )
        },
      )
      .finally(() => {
        if (this.#running.get(a.leaseId) === running) this.#running.delete(a.leaseId)
      })
  }
}
