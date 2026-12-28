/**
 * Live worker connections and the dispatcher. One instance per control-plane process;
 * connections are in memory, state is in PostgreSQL.
 */
import { issueExecutionToken } from "../auth.ts"
import { scrub, scrubDeep } from "../secrets.ts"
import type { SQL } from "bun"
import { pack, unpack } from "msgpackr"
import {
  CLOSE,
  type Refusal,
  type ServerFrame,
  WorkerFrame,
  type WorkerFrame as WorkerFrameT,
} from "../domain/worker-protocol.ts"
import {
  claimNext,
  disconnectWorker,
  expireLeases,
  heartbeat,
  reconcile,
  registerWorker,
  report,
} from "../tasks/store.ts"
import { log } from "../telemetry.ts"

/** The part of a WebSocket the hub needs; lets tests and Bun's server socket both fit. */
export interface Socket {
  send(data: Uint8Array): unknown
  close(code?: number, reason?: string): void
}

export interface HubOptions {
  readonly heartbeatMs?: number
  readonly leaseTtlMs?: number
  /** How often expired leases are collected and the queue is rechecked. */
  readonly sweepMs?: number
  /** Frames a connection may have waiting before it is closed as overloaded. */
  readonly maxPendingFrames?: number
  readonly onEventAppended?: () => void
}

interface Connection {
  readonly workerId: string
  readonly sessionId: string
  readonly socket: Socket
  slots: number
  /** Leases this connection is working on. */
  readonly active: Set<string>
  ready: boolean
  pending: number
  tail: Promise<void>
  closed: boolean
  /** Why the server ended the connection, when it did. */
  endReason: string | null
  /** When the token that opened the socket stops working, in epoch ms; null for never. */
  readonly expiresAt: number | null
}

const REPLACED = "replaced by a newer connection"

export class WorkerHub implements AsyncDisposable {
  readonly #sql: SQL
  readonly #heartbeatMs: number
  readonly #leaseTtlMs: number
  readonly #maxPending: number
  readonly #onEvent: () => void
  readonly #byWorker = new Map<string, Connection>()
  /** Every open socket, registered or not. */
  readonly #open = new Set<Connection>()
  readonly #timer: ReturnType<typeof setInterval>
  #dispatching: Promise<void> | null = null
  #again = false

  constructor(sql: SQL, o: HubOptions = {}) {
    this.#sql = sql
    this.#heartbeatMs = o.heartbeatMs ?? 10_000
    this.#leaseTtlMs = o.leaseTtlMs ?? 30_000
    this.#maxPending = o.maxPendingFrames ?? 256
    this.#onEvent = o.onEventAppended ?? (() => {})
    this.#timer = setInterval(() => void this.sweep(), o.sweepMs ?? 2_000)
  }

  /** Call when an authenticated worker's socket opens. */
  open(workerId: string, socket: Socket, tokenExpiresAt: Date | null = null): Connection {
    const conn: Connection = {
      workerId,
      sessionId: Bun.randomUUIDv7(),
      socket,
      slots: 0,
      active: new Set(),
      ready: false,
      pending: 0,
      tail: Promise.resolve(),
      closed: false,
      endReason: null,
      expiresAt: tokenExpiresAt === null ? null : tokenExpiresAt.getTime(),
    }
    this.#open.add(conn)
    return conn
  }

  /**
   * Closes every socket of a worker whose credential stopped being valid. Its leases
   * expire and the tasks go to someone else.
   */
  disconnect(workerId: string): number {
    let closed = 0
    for (const conn of [...this.#open]) {
      if (conn.workerId !== workerId) continue
      this.#drop(conn, CLOSE.unauthorized, "credential revoked")
      closed++
    }
    return closed
  }

  /** Call for every message. Frames of one connection are handled strictly in order. */
  message(conn: Connection, data: Uint8Array): void {
    if (conn.closed) return
    if (++conn.pending > this.#maxPending) {
      // The transport cannot slow a worker down, so a flood ends the connection.
      this.#drop(conn, CLOSE.overloaded, "too many pending frames")
      return
    }
    conn.tail = conn.tail.then(async () => {
      conn.pending--
      if (conn.closed) return
      let frame: WorkerFrameT
      try {
        frame = WorkerFrame.parse(unpack(data))
      } catch {
        this.#drop(conn, CLOSE.protocol, "invalid frame")
        return
      }
      try {
        await this.#handle(conn, frame)
      } catch (err) {
        log("error", "worker frame failed", {
          workerId: conn.workerId,
          frame: frame.t,
          error: (err as Error).name,
        })
        this.#drop(conn, 1011, "internal error")
      }
    })
  }

  /** Call when the socket closes. Leases are left to expire so a quick reconnect keeps them. */
  async close(conn: Connection, code?: number): Promise<void> {
    conn.closed = true
    this.#open.delete(conn)
    if (this.#byWorker.get(conn.workerId) === conn) this.#byWorker.delete(conn.workerId)
    // Only a session that said hello was ever recorded as connected, and one that was
    // replaced is covered by the event of the connection that replaced it.
    if (!conn.ready || conn.endReason === REPLACED) return
    // 1005 is a close without a code, which is how a worker ends normally.
    const orderly = code === 1000 || code === 1001 || code === 1005
    const reason = conn.endReason ?? (orderly ? "closed by worker" : "connection lost")
    if ((await disconnectWorker(this.#sql, conn, reason)) > 0) this.#onEvent()
    log("info", "worker disconnected", { workerId: conn.workerId, reason })
  }

  /** Tells the worker holding a lease to stop. No-op if it is not connected. */
  cancel(workerId: string, leaseId: string): void {
    const conn = this.#byWorker.get(workerId)
    if (conn?.active.has(leaseId)) this.#send(conn, { t: "cancel", leaseId })
  }

  /** Hands queued tasks to workers with free slots. Coalesces concurrent calls. */
  dispatch(): Promise<void> {
    if (this.#dispatching !== null) {
      this.#again = true
      return this.#dispatching
    }
    this.#dispatching = (async () => {
      try {
        do {
          this.#again = false
          await this.#dispatchOnce()
        } while (this.#again)
      } catch (err) {
        log("warn", "dispatch failed; will retry on next sweep", { error: (err as Error).name })
      } finally {
        this.#dispatching = null
      }
    })()
    return this.#dispatching
  }

  /** Collects expired leases, then dispatches. Runs on a timer; safe to call directly. */
  async sweep(): Promise<void> {
    const now = Date.now()
    for (const conn of [...this.#open]) {
      if (conn.expiresAt !== null && conn.expiresAt <= now) {
        this.#drop(conn, CLOSE.unauthorized, "credential expired")
      }
    }
    try {
      const expired = await expireLeases(this.#sql)
      if (expired > 0) this.#onEvent()
    } catch (err) {
      log("warn", "lease sweep failed", { error: (err as Error).name })
    }
    await this.dispatch()
  }

  get connected(): number {
    return this.#byWorker.size
  }

  async [Symbol.asyncDispose](): Promise<void> {
    clearInterval(this.#timer)
    for (const conn of [...this.#byWorker.values()]) this.#drop(conn, 1001, "shutting down")
    await this.#dispatching
  }

  async #dispatchOnce(): Promise<void> {
    let assigned = true
    while (assigned) {
      assigned = false
      // One task per worker per round, so work spreads instead of filling the first worker.
      for (const conn of this.#byWorker.values()) {
        if (conn.closed || !conn.ready || conn.active.size >= conn.slots) continue
        const a = await claimNext(this.#sql, conn, this.#leaseTtlMs)
        if (a === null) continue
        conn.active.add(a.leaseId)
        const credential = await issueExecutionToken(this.#sql, conn.workerId, a.leaseId)
        this.#send(conn, { t: "assign", ...a, credential })
        this.#onEvent()
        assigned = true
      }
    }
  }

  async #handle(conn: Connection, frame: WorkerFrameT): Promise<void> {
    if (frame.t === "hello") {
      if (conn.ready) return this.#drop(conn, CLOSE.protocol, "hello sent twice")
      const previous = this.#byWorker.get(conn.workerId)
      if (previous !== undefined) this.#drop(previous, CLOSE.replaced, REPLACED)
      const recorded = await registerWorker(
        this.#sql,
        conn.workerId,
        conn.sessionId,
        frame.labels,
        frame.slots,
      )
      const r = await reconcile(this.#sql, conn.workerId, frame.leases, this.#leaseTtlMs)
      if (recorded > 0 || r.released > 0) this.#onEvent()
      conn.slots = frame.slots
      for (const id of r.keep) conn.active.add(id)
      conn.ready = true
      this.#byWorker.set(conn.workerId, conn)
      this.#send(conn, {
        t: "welcome",
        workerId: conn.workerId,
        heartbeatMs: this.#heartbeatMs,
        leaseTtlMs: this.#leaseTtlMs,
        keep: r.keep,
        abort: r.abort,
      })
      log("info", "worker connected", {
        workerId: conn.workerId,
        slots: frame.slots,
        kept: r.keep.length,
      })
      void this.dispatch()
      return
    }
    if (!conn.ready) return this.#drop(conn, CLOSE.protocol, "hello required first")

    if (frame.t === "heartbeat") {
      const abort = await heartbeat(this.#sql, conn, frame.leases, this.#leaseTtlMs)
      for (const id of abort) conn.active.delete(id)
      this.#send(conn, { t: "heartbeat_ack", abort })
      if (abort.length > 0) void this.dispatch()
      return
    }

    const ref = { leaseId: frame.leaseId, fencing: frame.fencing }
    const outcome = await report(
      this.#sql,
      conn.workerId,
      ref,
      // What a handler reports is stored and published. A credential in it is masked
      // rather than refused, so the work is not lost.
      frame.t === "progress"
        ? {
            t: "progress",
            message: frame.message === undefined ? undefined : scrub(frame.message),
            percent: frame.percent,
          }
        : frame.t === "complete"
          ? { t: "complete", result: scrubDeep(frame.result) }
          : frame.t === "fail"
            ? { t: "fail", error: scrub(frame.error), retryable: frame.retryable }
            : { t: frame.t },
    )
    if (outcome.ok) {
      this.#send(conn, { t: "ack", seq: frame.seq, ok: true })
      this.#onEvent()
      if (outcome.freedSlot) {
        conn.active.delete(frame.leaseId)
        void this.dispatch()
      }
    } else {
      // The lease is not this worker's any more; stop counting it against its slots.
      const reason: Refusal = outcome.reason
      if (reason !== "invalid") conn.active.delete(frame.leaseId)
      this.#send(conn, { t: "ack", seq: frame.seq, ok: false, reason })
      if (reason !== "invalid") void this.dispatch()
    }
  }

  #send(conn: Connection, frame: ServerFrame): void {
    if (!conn.closed) conn.socket.send(pack(frame))
  }

  #drop(conn: Connection, code: number, reason: string): void {
    if (conn.closed) return
    conn.closed = true
    conn.endReason = reason
    this.#open.delete(conn)
    if (this.#byWorker.get(conn.workerId) === conn) this.#byWorker.delete(conn.workerId)
    conn.socket.close(code, reason)
  }
}

export type { Connection }
