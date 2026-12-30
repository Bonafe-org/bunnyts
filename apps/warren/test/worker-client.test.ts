/**
 * The worker client against a scripted control plane: no database, so these run
 * everywhere the unit tests do.
 */
import { afterEach, expect, test } from "bun:test"
import { pack, unpack } from "msgpackr"
import {
  MAX_FRAME_BYTES,
  type ServerFrame,
  WORKER_SUBPROTOCOL,
  type WorkerFrame,
} from "../src/domain/worker-protocol.ts"
import { Worker } from "../src/workers/client.ts"
import { until } from "./helpers.ts"

const LEASE = "0199d1c8-7a53-7000-8000-000000000001"
const TASK = "0199d1c8-7a53-7000-8000-000000000002"

let stop: (() => Promise<void>) | null = null
afterEach(async () => {
  await stop?.()
  stop = null
})

/** Welcomes a worker, assigns it one task of `kind`, and records what it sends. */
function controlPlane(kind: string): { url: string; frames: WorkerFrame[] } {
  const frames: WorkerFrame[] = []
  const send = (ws: { send(data: Uint8Array): unknown }, frame: ServerFrame): void =>
    void ws.send(pack(frame))
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req, srv) {
      const upgraded = srv.upgrade(req, {
        headers: { "sec-websocket-protocol": WORKER_SUBPROTOCOL },
      })
      return upgraded ? undefined : new Response("upgrade required", { status: 426 })
    },
    websocket: {
      message(ws, data) {
        const frame = unpack(data as Buffer) as WorkerFrame
        frames.push(frame)
        if (frame.t === "hello") {
          send(ws, {
            t: "welcome",
            workerId: "w",
            heartbeatMs: 60_000,
            leaseTtlMs: 120_000,
            keep: [],
            abort: [],
          })
          send(ws, {
            t: "assign",
            leaseId: LEASE,
            fencing: 1,
            expiresAt: new Date(Date.now() + 120_000).toISOString(),
            credential: "not-a-real-credential",
            task: { id: TASK, projectId: TASK, kind, input: {}, correlationId: TASK },
          })
        } else if ("seq" in frame) {
          send(ws, { t: "ack", seq: frame.seq, ok: true })
        }
      },
    },
  })
  stop = () => server.stop(true)
  return { url: `ws://127.0.0.1:${server.port}/v1/worker/connect`, frames }
}

test("a result too large for one frame fails the task instead of leaving it running", async () => {
  const { url, frames } = controlPlane("big")
  await using worker = new Worker({
    url,
    token: "t",
    handlers: { big: async () => ({ blob: "x".repeat(MAX_FRAME_BYTES + 1) }) },
  })
  await worker.start()

  const final = (): WorkerFrame | undefined =>
    frames.find((f) => f.t === "complete" || f.t === "fail" || f.t === "cancelled")
  await until(() => final() !== undefined, 5000)

  const frame = final()!
  expect(frame.t).toBe("fail")
  if (frame.t !== "fail") return
  expect(frame.retryable).toBe(false)
  expect(frame.error).toContain("frame limit")
  expect(frame.leaseId).toBe(LEASE)
  // Nothing left to renew: the worker no longer claims the lease.
  await until(() => worker.active === 0, 5000)
})

test("a result that fits is reported as complete", async () => {
  const { url, frames } = controlPlane("small")
  await using worker = new Worker({
    url,
    token: "t",
    handlers: { small: async () => ({ ok: true }) },
  })
  await worker.start()
  await until(() => frames.some((f) => f.t === "complete"), 5000)
  const frame = frames.find((f) => f.t === "complete")
  expect(frame).toMatchObject({ t: "complete", result: { ok: true } })
})
