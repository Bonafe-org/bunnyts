/**
 * Worker lifecycle against a real PostgreSQL, a real listener and real worker clients.
 * Skipped unless WARREN_TEST_DATABASE_URL is set. NATS is not needed here.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { pack as encode } from "msgpackr"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import type { Envelope } from "../src/domain/envelope.ts"
import type { Task } from "../src/domain/task.ts"
import { WORKER_SUBPROTOCOL } from "../src/domain/worker-protocol.ts"
import { startServer, type WarrenServer } from "../src/http/server.ts"
import { report } from "../src/tasks/store.ts"
import { PermanentFailure, type TaskHandler, Worker } from "../src/workers/client.ts"
import { resetDatabase, until } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
const pack = (frame: unknown): ArrayBuffer => encode(frame) as unknown as ArrayBuffer

describe.skipIf(DB_URL === undefined)("workers, tasks and leases", () => {
  let sql: SQL
  let server: WarrenServer
  let base: string
  const adminToken = generateToken()
  const realLog = console.log

  async function call(method: string, path: string, token: string | null, body?: unknown) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: token === null ? {} : { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: (await res.json()) as any }
  }

  async function actor(kind: string): Promise<{ id: string; token: string }> {
    const name = `${kind}-${Bun.randomUUIDv7().slice(-12)}`
    const r = await call("POST", "/v1/actors", adminToken, { kind, name })
    return { id: r.json.actor.id, token: r.json.token }
  }

  /** A project with an owner and `n` worker actors that are members of it. */
  async function setup(n = 1) {
    const owner = await actor("human")
    const p = await call("POST", "/v1/projects", owner.token, {
      slug: `p-${Bun.randomUUIDv7().slice(-12)}`,
      name: "T",
    })
    const projectId: string = p.json.project.id
    const workers = []
    for (let i = 0; i < n; i++) {
      const w = await actor("worker")
      await call("PUT", `/v1/projects/${projectId}/members/${w.id}`, owner.token, {
        role: "member",
      })
      workers.push(w)
    }
    const submit = async (body: Record<string, unknown> = { kind: "echo" }): Promise<Task> =>
      (await call("POST", `/v1/projects/${projectId}/tasks`, owner.token, body)).json.task
    const get = async (id: string): Promise<Task> =>
      (await call("GET", `/v1/projects/${projectId}/tasks/${id}`, owner.token)).json.task
    const state = (id: string, s: string) => until(async () => (await get(id)).state === s)
    const types = async (taskId: string): Promise<string[]> => {
      const r = await call("GET", `/v1/projects/${projectId}/events?limit=500`, owner.token)
      return (r.json.events as { envelope: Envelope }[])
        .filter((e) => e.envelope.context.taskId === taskId)
        .map((e) => e.envelope.type.replace("warren.task.", ""))
    }
    return { owner, projectId, workers, submit, get, state, types }
  }

  function worker(
    token: string,
    handlers: Record<string, TaskHandler>,
    o: { labels?: string[]; slots?: number } = {},
  ): Worker {
    return new Worker({
      url: `${base.replace("http", "ws")}/v1/worker/connect`,
      token,
      handlers,
      reconnectMs: 50,
      ...o,
    })
  }

  /** A handler that waits until released or aborted. */
  function gate() {
    let open!: () => void
    const opened = new Promise<void>((r) => (open = r))
    let started = 0
    const handler: TaskHandler = async ({ signal }) => {
      started++
      await Promise.race([
        opened,
        new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
      ])
      return { ok: true }
    }
    return { handler, open, started: () => started }
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(adminToken))
    server = startServer({
      sql,
      host: "127.0.0.1",
      port: 0,
      hub: { heartbeatMs: 100, leaseTtlMs: 600, sweepMs: 100, maxPendingFrames: 64 },
    })
    base = `http://127.0.0.1:${server.port}`
  })

  afterAll(async () => {
    await server?.[Symbol.asyncDispose]()
    await sql?.close()
    console.log = realLog
  })

  test("a worker runs a task end to end", async () => {
    const s = await setup()
    await using w = worker(s.workers[0]!.token, {
      echo: async ({ task, progress }) => {
        progress({ message: "half way", percent: 50 })
        return { echoed: task.input }
      },
    })
    await w.start()
    const task = await s.submit({ kind: "echo", input: { hello: "warren" } })
    await s.state(task.id, "succeeded")
    const done = await s.get(task.id)
    expect(done.result).toEqual({ echoed: { hello: "warren" } })
    expect(done.attempt).toBe(1)
    expect(done.finishedAt).not.toBeNull()
    expect(await s.types(task.id)).toEqual([
      "created",
      "leased",
      "started",
      "progress",
      "succeeded",
    ])
  })

  test("the worker endpoint rejects missing tokens and non-worker actors", async () => {
    const human = await actor("human")
    const url = `${base}/v1/worker/connect`
    expect((await fetch(url)).status).toBe(401)
    expect((await fetch(url, { headers: { authorization: `Bearer ${human.token}` } })).status).toBe(
      403,
    )
  })

  test("a worker only receives tasks from projects it belongs to, with labels it has", async () => {
    const s = await setup()
    const outsider = await actor("worker")
    const ran: string[] = []
    const handlers = (name: string) => ({ echo: async () => (ran.push(name), {}) })
    await using a = worker(outsider.token, handlers("outsider"), { labels: ["gpu"] })
    await using b = worker(s.workers[0]!.token, handlers("member"), { labels: ["linux"] })
    await a.start()
    await b.start()
    const needsGpu = await s.submit({ kind: "echo", requiredLabels: ["gpu"] })
    const plain = await s.submit({ kind: "echo", requiredLabels: ["linux"] })
    await s.state(plain.id, "succeeded")
    await Bun.sleep(300)
    expect(ran).toEqual(["member"])
    expect((await s.get(needsGpu.id)).state).toBe("queued")
  })

  test("creating a task twice with the same id runs it once", async () => {
    const s = await setup()
    let runs = 0
    await using w = worker(s.workers[0]!.token, { echo: async () => (runs++, {}) })
    await w.start()
    const id = Bun.randomUUIDv7()
    const first = await call("POST", `/v1/projects/${s.projectId}/tasks`, s.owner.token, {
      id,
      kind: "echo",
    })
    const second = await call("POST", `/v1/projects/${s.projectId}/tasks`, s.owner.token, {
      id,
      kind: "echo",
    })
    expect([first.status, second.status]).toEqual([201, 200])
    await s.state(id, "succeeded")
    await Bun.sleep(300)
    expect(runs).toBe(1)
  })

  test("many tasks across several workers each run exactly once", async () => {
    const s = await setup(4)
    const runs = new Map<string, number>()
    const handler: TaskHandler = async ({ task }) => {
      runs.set(task.id, (runs.get(task.id) ?? 0) + 1)
      await Bun.sleep(5)
      return {}
    }
    const ws = s.workers.map((w) => worker(w.token, { echo: handler }, { slots: 2 }))
    await Promise.all(ws.map((w) => w.start()))
    const tasks = await Promise.all(Array.from({ length: 40 }, () => s.submit()))
    for (const t of tasks) await s.state(t.id, "succeeded")
    expect(runs.size).toBe(40)
    expect([...runs.values()].every((n) => n === 1)).toBe(true)
    for (const w of ws) await w[Symbol.asyncDispose]()
  })

  describe("reports", () => {
    test("completing twice is accepted and changes nothing; a wrong token is refused", async () => {
      const s = await setup()
      const g = gate()
      await using w = worker(s.workers[0]!.token, { echo: g.handler })
      await w.start()
      const task = await s.submit()
      await s.state(task.id, "running")
      const rows = await sql`SELECT id, fencing FROM lease WHERE task_id = ${task.id}`
      const ref = { leaseId: rows[0]!.id as string, fencing: rows[0]!.fencing as number }
      const workerId = s.workers[0]!.id
      const wrong = await report(
        sql,
        workerId,
        { ...ref, fencing: 99 },
        { t: "complete", result: {} },
      )
      expect(wrong).toEqual({ ok: false, reason: "stale_lease" })
      const other = await report(sql, s.owner.id, ref, { t: "complete", result: {} })
      expect(other).toEqual({ ok: false, reason: "unknown_lease" })
      const selfCancel = await report(sql, workerId, ref, { t: "cancelled" })
      expect(selfCancel).toEqual({ ok: false, reason: "invalid" })

      const first = await report(sql, workerId, ref, { t: "complete", result: { n: 1 } })
      const second = await report(sql, workerId, ref, { t: "complete", result: { n: 2 } })
      expect(first).toEqual({ ok: true, freedSlot: true })
      expect(second).toEqual({ ok: true, freedSlot: false })
      const failAfter = await report(sql, workerId, ref, { t: "fail", error: "x", retryable: true })
      expect(failAfter).toEqual({ ok: false, reason: "stale_lease" })
      const done = await s.get(task.id)
      expect(done.state).toBe("succeeded")
      expect(done.result).toEqual({ n: 1 })
      expect((await s.types(task.id)).filter((t) => t === "succeeded")).toHaveLength(1)
      g.open()
    })

    test("a failing task is retried up to its limit, then fails with the error", async () => {
      const s = await setup()
      let runs = 0
      await using w = worker(s.workers[0]!.token, {
        echo: async () => {
          runs++
          throw new Error("disk full")
        },
      })
      await w.start()
      const task = await s.submit({ kind: "echo", maxAttempts: 3 })
      await s.state(task.id, "failed")
      const done = await s.get(task.id)
      expect(runs).toBe(3)
      expect(done.attempt).toBe(3)
      expect(done.error).toBe("disk full")
    })

    test("a permanent failure and an unknown kind are not retried", async () => {
      const s = await setup()
      let runs = 0
      await using w = worker(s.workers[0]!.token, {
        echo: async () => {
          runs++
          throw new PermanentFailure("bad input")
        },
      })
      await w.start()
      const a = await s.submit()
      const b = await s.submit({ kind: "nobody-handles-this" })
      await s.state(a.id, "failed")
      await s.state(b.id, "failed")
      expect(runs).toBe(1)
      expect((await s.get(b.id)).attempt).toBe(1)
    })
  })

  describe("cancellation", () => {
    test("a queued task is cancelled at once and never runs; repeating is a no-op", async () => {
      const s = await setup()
      const task = await s.submit()
      const path = `/v1/projects/${s.projectId}/tasks/${task.id}/cancel`
      const first = await call("POST", path, s.owner.token)
      const second = await call("POST", path, s.owner.token)
      expect(first.json.task.state).toBe("cancelled")
      expect(second.json.task.state).toBe("cancelled")
      let runs = 0
      await using w = worker(s.workers[0]!.token, { echo: async () => (runs++, {}) })
      await w.start()
      await Bun.sleep(300)
      expect(runs).toBe(0)
      expect((await s.types(task.id)).filter((t) => t === "cancelled")).toHaveLength(1)
    })

    test("a running task is told to stop and ends cancelled", async () => {
      const s = await setup()
      const g = gate()
      await using w = worker(s.workers[0]!.token, { echo: g.handler })
      await w.start()
      const task = await s.submit()
      await s.state(task.id, "running")
      await call("POST", `/v1/projects/${s.projectId}/tasks/${task.id}/cancel`, s.owner.token)
      await s.state(task.id, "cancelled")
      expect(await s.types(task.id)).toEqual([
        "created",
        "leased",
        "started",
        "cancel_requested",
        "cancelled",
      ])
      expect(w.active).toBe(0)
    })

    test("a cancel is honoured even if the worker vanishes", async () => {
      const s = await setup()
      const g = gate()
      const w = worker(s.workers[0]!.token, { echo: g.handler })
      await w.start()
      const task = await s.submit()
      await s.state(task.id, "running")
      await w[Symbol.asyncDispose]()
      await call("POST", `/v1/projects/${s.projectId}/tasks/${task.id}/cancel`, s.owner.token)
      await s.state(task.id, "cancelled")
      expect((await s.get(task.id)).attempt).toBe(1)
    })

    test("a reader cannot create or cancel tasks", async () => {
      const s = await setup()
      const reader = await actor("agent")
      await call("PUT", `/v1/projects/${s.projectId}/members/${reader.id}`, s.owner.token, {
        role: "reader",
      })
      const task = await s.submit()
      expect(
        (await call("POST", `/v1/projects/${s.projectId}/tasks`, reader.token, { kind: "echo" }))
          .status,
      ).toBe(403)
      expect(
        (await call("POST", `/v1/projects/${s.projectId}/tasks/${task.id}/cancel`, reader.token))
          .status,
      ).toBe(403)
      expect(
        (await call("GET", `/v1/projects/${s.projectId}/tasks/${task.id}`, reader.token)).status,
      ).toBe(200)
    })
  })

  describe("disconnection and recovery", () => {
    test("a worker that disappears loses the lease; another worker finishes the task", async () => {
      const s = await setup(2)
      const stuck = gate()
      const first = worker(s.workers[0]!.token, { echo: stuck.handler })
      await first.start()
      const task = await s.submit()
      await s.state(task.id, "running")
      await first[Symbol.asyncDispose]()

      await using second = worker(s.workers[1]!.token, { echo: async () => ({ by: "second" }) })
      await second.start()
      await s.state(task.id, "succeeded")
      const done = await s.get(task.id)
      expect(done.attempt).toBe(2)
      expect(done.result).toEqual({ by: "second" })
      expect(await s.types(task.id)).toEqual([
        "created",
        "leased",
        "started",
        "lease_expired",
        "requeued",
        "leased",
        "started",
        "succeeded",
      ])
    })

    test("the worker whose lease expired cannot complete the task afterwards", async () => {
      const s = await setup(2)
      const stuck = gate()
      const first = worker(s.workers[0]!.token, { echo: stuck.handler })
      await first.start()
      const task = await s.submit()
      await s.state(task.id, "running")
      const old = (await sql`SELECT id, fencing FROM lease WHERE task_id = ${task.id}`)[0]!
      await first[Symbol.asyncDispose]()
      await until(
        async () =>
          (await s.get(task.id)).attempt === 2 || (await s.get(task.id)).state === "queued",
      )
      const late = await report(
        sql,
        s.workers[0]!.id,
        { leaseId: old.id as string, fencing: old.fencing as number },
        { t: "complete", result: { by: "zombie" } },
      )
      expect(late).toEqual({ ok: false, reason: "stale_lease" })
      expect((await s.get(task.id)).result).toBeNull()
    })

    test("a worker that reconnects in time keeps its lease and runs the task once", async () => {
      const s = await setup()
      const g = gate()
      await using w = worker(s.workers[0]!.token, { echo: g.handler })
      await w.start()
      const task = await s.submit()
      await s.state(task.id, "running")
      w.dropConnection()
      await until(async () => {
        const r = await call("GET", `/v1/projects/${s.projectId}/workers`, s.owner.token)
        return r.json.workers[0].status === "online" && server.hub.connected >= 1
      })
      await Bun.sleep(800) // longer than the lease: it must have been renewed after reconnecting
      g.open()
      await s.state(task.id, "succeeded")
      expect((await s.get(task.id)).attempt).toBe(1)
      expect(g.started()).toBe(1)
    })

    test("a result produced while disconnected is delivered after reconnecting", async () => {
      const s = await setup()
      const self: { worker?: Worker } = {}
      await using w = worker(s.workers[0]!.token, {
        echo: async () => {
          self.worker?.dropConnection()
          return { offline: true }
        },
      })
      self.worker = w
      await w.start()
      const task = await s.submit()
      await s.state(task.id, "succeeded")
      const done = await s.get(task.id)
      expect(done.result).toEqual({ offline: true })
      expect(done.attempt).toBe(1)
    })

    test("a worker that restarts without its work has the task requeued immediately", async () => {
      const s = await setup()
      const stuck = gate()
      const before = worker(s.workers[0]!.token, { echo: stuck.handler })
      await before.start()
      const task = await s.submit()
      await s.state(task.id, "running")
      await before[Symbol.asyncDispose]()
      // Same identity, fresh process: it reports no leases.
      await using after = worker(s.workers[0]!.token, { echo: async () => ({ by: "restarted" }) })
      await after.start()
      await s.state(task.id, "succeeded")
      const types = await s.types(task.id)
      expect(types).toContain("lease_released")
      expect(types).not.toContain("lease_expired")
      expect((await s.get(task.id)).attempt).toBe(2)
    })

    test("a second connection with the same identity replaces the first", async () => {
      const s = await setup()
      const logs: string[] = []
      const first = new Worker({
        url: `${base.replace("http", "ws")}/v1/worker/connect`,
        token: s.workers[0]!.token,
        handlers: {},
        onLog: (m) => logs.push(m),
      })
      await first.start()
      await using second = worker(s.workers[0]!.token, { echo: async () => ({ by: "second" }) })
      await second.start()
      await until(() => logs.some((l) => l.includes("replaced")))
      const task = await s.submit()
      await s.state(task.id, "succeeded")
      expect((await s.get(task.id)).result).toEqual({ by: "second" })
    })

    test("worker health is visible to project members", async () => {
      const s = await setup()
      const list = async () =>
        (await call("GET", `/v1/projects/${s.projectId}/workers`, s.owner.token)).json.workers
      expect((await list())[0].status).toBe("offline")
      const w = worker(s.workers[0]!.token, {}, { labels: ["linux"], slots: 3 })
      await w.start()
      const online = (await list())[0]
      expect(online).toMatchObject({
        status: "online",
        labels: ["linux"],
        slots: 3,
        activeLeases: 0,
      })
      await w[Symbol.asyncDispose]()
      await until(async () => (await list())[0].status === "offline")
    })
  })

  describe("protocol abuse", () => {
    async function raw(token: string): Promise<{ ws: WebSocket; closed: Promise<number> }> {
      const ws = new WebSocket(`${base.replace("http", "ws")}/v1/worker/connect`, {
        headers: { authorization: `Bearer ${token}` },
        protocols: [WORKER_SUBPROTOCOL],
      } as unknown as string[])
      ws.binaryType = "arraybuffer"
      const closed = new Promise<number>((r) => (ws.onclose = (ev) => r(ev.code)))
      await new Promise<void>((r) => (ws.onopen = () => r()))
      return { ws, closed }
    }

    test("an invalid frame closes the connection", async () => {
      const s = await setup()
      const { ws, closed } = await raw(s.workers[0]!.token)
      ws.send(pack({ t: "hello", protocol: 999, labels: [], slots: 1, leases: [] }))
      expect(await closed).toBe(4400)
    })

    test("frames before hello close the connection", async () => {
      const s = await setup()
      const { ws, closed } = await raw(s.workers[0]!.token)
      ws.send(pack({ t: "heartbeat", leases: [] }))
      expect(await closed).toBe(4400)
    })

    test("a flood of frames closes the connection instead of growing memory", async () => {
      const s = await setup()
      const { ws, closed } = await raw(s.workers[0]!.token)
      ws.send(pack({ t: "hello", protocol: 1, labels: [], slots: 1, leases: [] }))
      const beat = pack({ t: "heartbeat", leases: [] })
      for (let i = 0; i < 5000; i++) ws.send(beat)
      expect(await closed).toBe(4429)
    })
  })
})
