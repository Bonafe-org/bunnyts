/**
 * The viewer against a real Warren: a worker runs tasks, the follower reads the event
 * log over HTTP, and the screen is rendered. Skipped unless WARREN_TEST_DATABASE_URL is set.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { Redacted, Worker } from "bunny-warren/worker"
import { render } from "ink-testing-library"
import { generateToken, hashToken } from "../../warren/src/auth.ts"
import { ensureBootstrapAdmin } from "../../warren/src/bootstrap.ts"
import { startServer, type WarrenServer } from "../../warren/src/http/server.ts"
import { resetDatabase, until } from "../../warren/test/helpers.ts"
import { WarrenClient, type WorkerView } from "../src/client.ts"
import { follow, type Status } from "../src/feed.ts"
import { apply, EMPTY, type ViewState } from "../src/state.ts"
import { App, type Snapshot, type Store } from "../src/ui.tsx"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
if (DB_URL === undefined)
  console.warn("watch integration tests skipped: set WARREN_TEST_DATABASE_URL")

// Strips colour codes from rendered frames.
const plain = (frame: string | undefined): string => (frame ?? "").replace(/\u001b\[[0-9;]*m/g, "")

describe.skipIf(DB_URL === undefined)("warren-watch", () => {
  let sql: SQL
  let server: WarrenServer
  let base: string
  const adminToken = generateToken()
  let owner: { token: string }
  let workerActor: { actor: { id: string; name: string }; token: string }
  let projectId: string
  let worker: Worker
  const taskIds: string[] = []

  async function call(method: string, path: string, token: string, body?: unknown): Promise<any> {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return res.json()
  }

  /** Follows the project until `done`, and returns what the viewer saw. */
  async function watch(
    token: string,
    done: (view: ViewState, workers: WorkerView[], statuses: Status[]) => boolean,
    project = projectId,
  ): Promise<{ view: ViewState; workers: WorkerView[]; statuses: Status[] }> {
    const abort = new AbortController()
    let view = EMPTY
    let workers: WorkerView[] = []
    const statuses: Status[] = []
    const check = (): void => {
      if (done(view, workers, statuses)) abort.abort()
    }
    const timer = setTimeout(() => abort.abort(), 15_000)
    await follow({
      client: new WarrenClient({ baseUrl: base, token: Redacted.make(token) }),
      projectId: project,
      intervalMs: 250,
      pageSize: 7,
      signal: abort.signal,
      onEvents: (events) => {
        view = apply(view, events)
        check()
      },
      onWorkers: (w) => {
        workers = w
        check()
      },
      onStatus: (s) => {
        statuses.push(s)
        check()
      },
    })
    clearTimeout(timer)
    return { view, workers, statuses }
  }

  beforeAll(async () => {
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(adminToken))
    server = startServer({ sql, host: "127.0.0.1", port: 0 })
    base = `http://127.0.0.1:${server.port}`
    owner = await call("POST", "/v1/actors", adminToken, { kind: "human", name: "watch-owner" })
    workerActor = await call("POST", "/v1/actors", adminToken, {
      kind: "worker",
      name: "watch-worker",
    })
    const p = await call("POST", "/v1/projects", owner.token, {
      slug: "watch-test",
      name: "Watch Test",
    })
    projectId = p.project.id
    await call("PUT", `/v1/projects/${projectId}/members/${workerActor.actor.id}`, owner.token, {
      role: "member",
    })
    const tries = new Map<string, number>()
    worker = new Worker({
      url: `${base.replace("http", "ws")}/v1/worker/connect`,
      token: workerActor.token,
      labels: ["linux"],
      slots: 2,
      reconnectMs: 50,
      handlers: {
        flaky: async (ctx) => {
          const n = (tries.get(ctx.task.id) ?? 0) + 1
          tries.set(ctx.task.id, n)
          ctx.progress({ percent: 50, message: `try ${n}` })
          if (n === 1) throw new Error("connection reset")
          return { ok: true }
        },
        broken: async () => {
          throw new Error("exit code 2")
        },
      },
    })
    await worker.start()
    for (const body of [{ kind: "flaky" }, { kind: "broken", maxAttempts: 1 }]) {
      taskIds.push(
        (await call("POST", `/v1/projects/${projectId}/tasks`, owner.token, body)).task.id,
      )
    }
    await call("POST", `/v1/projects/${projectId}/events`, owner.token, {
      type: "build.finished",
      payload: { ok: true, artifact: "s3://bucket/key" },
    })
    // Two model calls against a provider that allows one a minute: go, then wait.
    await call("PUT", "/v1/governor/providers/watch-prov", adminToken, { name: "watch-prov" })
    await call(
      "PUT",
      `/v1/governor/providers/watch-prov/limits/${encodeURIComponent("*")}`,
      adminToken,
      {
        confidence: "manual_estimate",
        sourceNote: "test",
        requestsPerMinute: 1,
      },
    )
    for (let i = 0; i < 2; i++) {
      await call("POST", "/v1/governor/providers/watch-prov/admissions", owner.token, {
        id: Bun.randomUUIDv7(),
        projectId,
        model: "m1",
        priority: "critical",
      })
    }
    await until(async () => {
      const states = await Promise.all(
        taskIds.map(
          async (id) =>
            (await call("GET", `/v1/projects/${projectId}/tasks/${id}`, owner.token)).task.state,
        ),
      )
      return states[0] === "succeeded" && states[1] === "failed"
    })
  })

  afterAll(async () => {
    await worker[Symbol.asyncDispose]()
    await server[Symbol.asyncDispose]()
    await sql.close()
  })

  test("shows every event the server stored, in order, with its content", async () => {
    const { view, statuses } = await watch(owner.token, (_v, _w, s) =>
      s.some((x) => x.kind === "live"),
    )
    const stored = (await sql`
      SELECT seq::text AS seq, envelope FROM event_log WHERE project_id = ${projectId} ORDER BY seq`) as {
      seq: string
      envelope: Record<string, unknown>
    }[]
    expect(stored.length).toBeGreaterThan(10)
    // More than one page was needed, and nothing was lost or repeated between pages.
    expect(statuses.some((s) => s.kind === "catching_up")).toBe(true)
    expect(view.feed.map((l) => l.seq)).toEqual(stored.map((r) => r.seq))
    expect(view.feed.map((l) => l.envelope)).toEqual(
      stored.map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope)),
    )
    expect(view.totals.events).toBe(stored.length)
  })

  test("shows the attempts and final state of each task", async () => {
    const { view, workers } = await watch(
      owner.token,
      (_v, w, s) => s.some((x) => x.kind === "live") && w.length > 0,
    )
    const flaky = view.tasks.get(taskIds[0]!)!
    expect(flaky).toMatchObject({ kind: "flaky", state: "succeeded", attempt: 2 })
    expect(flaky.attempts.map((a) => a.number)).toEqual([1, 2])
    expect(flaky.attempts[0]!.outcome).toBe("requeued")
    expect(flaky.attempts[1]!.outcome).toBe("succeeded")
    for (const a of flaky.attempts) {
      expect(a.workerId).toBe(workerActor.actor.id)
      expect(a.leaseId).not.toBeNull()
      expect(a.progressUpdates).toBe(1)
    }
    expect(flaky.attempts[0]!.leaseId).not.toBe(flaky.attempts[1]!.leaseId)

    const broken = view.tasks.get(taskIds[1]!)!
    expect(broken).toMatchObject({ state: "failed", error: "exit code 2", attempt: 1 })
    expect(broken.attempts[0]).toMatchObject({ outcome: "failed", detail: "exit code 2" })

    expect(workers).toHaveLength(1)
    expect(workers[0]).toMatchObject({
      name: "watch-worker",
      status: "online",
      slots: 2,
      labels: ["linux"],
    })
    expect(view.connections.get(workerActor.actor.id)).toMatchObject({ online: true, reason: null })
    expect(view.totals).toMatchObject({ pacingAdmitted: 1, pacingWaits: 1 })
    expect(view.feed.filter((l) => l.topic === "pacing").map((l) => l.type)).toEqual([
      "warren.admission.admitted",
      "warren.admission.deferred",
    ])
  })

  test("picks up what happens while it is watching", async () => {
    let created = false
    let newTask = ""
    const { view } = await watch(owner.token, (v, _w, s) => {
      if (s.some((x) => x.kind === "live") && !created) {
        created = true
        void call("POST", `/v1/projects/${projectId}/tasks`, owner.token, {
          kind: "broken",
          maxAttempts: 1,
        }).then((r) => (newTask = r.task.id))
      }
      return newTask !== "" && v.tasks.get(newTask)?.state === "failed"
    })
    expect(view.tasks.get(newTask)?.state).toBe("failed")
  })

  test("stops with a clear reason when the token or the project is wrong", async () => {
    const bad = await watch(generateToken(), (_v, _w, s) => s.some((x) => x.kind === "stopped"))
    expect(bad.statuses.at(-1)).toEqual({ kind: "stopped", reason: "the token was refused" })
    expect(bad.view.feed).toHaveLength(0)

    const outsider = await call("POST", "/v1/actors", adminToken, {
      kind: "human",
      name: "watch-outsider",
    })
    const denied = await watch(outsider.token, (_v, _w, s) => s.some((x) => x.kind === "stopped"))
    expect(denied.statuses.at(-1)).toEqual({
      kind: "stopped",
      reason: "this token has no access to the project",
    })
    expect(denied.view.feed).toHaveLength(0)
  })

  test("keeps trying when Warren is unreachable", async () => {
    const abort = new AbortController()
    const statuses: Status[] = []
    const done = follow({
      client: new WarrenClient({
        baseUrl: "http://127.0.0.1:9",
        token: Redacted.make(owner.token),
      }),
      projectId,
      intervalMs: 250,
      signal: abort.signal,
      onEvents: () => {},
      onWorkers: () => {},
      onStatus: (s) => {
        statuses.push(s)
        if (statuses.length >= 2) abort.abort()
      },
    })
    await done
    expect(statuses.every((s) => s.kind === "retrying")).toBe(true)
    expect(statuses[0]).toMatchObject({ reason: "cannot reach Warren" })
  })

  test("a person reads a proposed task on screen and approves it; an agent cannot", async () => {
    const agent = await call("POST", "/v1/actors", adminToken, {
      kind: "agent",
      name: "watch-agent",
    })
    await call("PUT", `/v1/projects/${projectId}/members/${agent.actor.id}`, owner.token, {
      role: "member",
    })
    const proposed = (
      await call("POST", `/v1/projects/${projectId}/tasks`, agent.token, {
        kind: "flaky",
        input: {
          command: "deploy production",
          note: "\u001b[2Jhidden",
          steps: Array.from({ length: 14 }, (_, i) => `step ${i}`),
        },
      })
    ).task
    expect(proposed.state).toBe("proposed")
    const stateNow = async () =>
      (await call("GET", `/v1/projects/${projectId}/tasks/${proposed.id}`, owner.token)).task.state

    /** The screen as seen with `token`, with the proposed task's details open. */
    async function screen(token: string) {
      const { view, workers } = await watch(
        owner.token,
        (v, _w, s) => s.some((x) => x.kind === "live") && v.tasks.has(proposed.id),
      )
      const client = new WarrenClient({ baseUrl: base, token: Redacted.make(token) })
      const snap: Snapshot = { view, workers, status: { kind: "live" } }
      const ui = render(
        <App
          store={{ get: () => snap, subscribe: () => () => {} }}
          title="t"
          actions={{
            task: (id) => client.task(projectId, id),
            decide: (id, verdict) => client.decide(projectId, id, verdict),
          }}
        />,
      )
      const press = async (key: string): Promise<string> => {
        ui.stdin.write(key)
        await Bun.sleep(120)
        return plain(ui.lastFrame())
      }
      const main = plain(ui.lastFrame())
      await press("\t")
      const detail = await press("\r")
      return { ui, press, main, detail }
    }

    const asAgent = await screen(agent.token)
    try {
      for (let i = 0; i < 4; i++) await asAgent.press("\u001b[6~")
      await asAgent.press("a")
      const refused = await asAgent.press("y")
      expect(refused).toContain("only a person with write access")
      expect(await stateNow()).toBe("proposed")
    } finally {
      asAgent.ui.unmount()
    }

    const asOwner = await screen(owner.token)
    try {
      expect(asOwner.main).toContain("(1 waiting for approval)")
      expect(asOwner.main).toMatch(/✋ \w{6} flaky\s+proposed/)
      // The proposed task is listed first, so it is the one that opened.
      expect(asOwner.detail).toContain(`Task ${proposed.id} proposed`)
      expect(asOwner.detail).toContain("No worker sees it until a person approves it")
      expect(asOwner.detail).toContain('"command": "deploy production"')
      // An escape sequence in the input does not reach the terminal.
      expect(asOwner.ui.lastFrame()).not.toContain("\u001b[2J")
      expect(asOwner.detail).toContain("a approve · r reject")
      // The input is longer than the screen: it must be read to the end first.
      expect(await asOwner.press("a")).toContain("scroll down to read the whole input first")
      for (let i = 0; i < 4; i++) await asOwner.press("\u001b[6~")
      // Any key but y backs out.
      expect(await asOwner.press("a")).toContain("Approve this task exactly as shown above?")
      await asOwner.press("n")
      expect(await stateNow()).toBe("proposed")
      await asOwner.press("a")
      expect(await asOwner.press("y")).toContain("approved")
      await until(async () => (await stateNow()) === "succeeded")
    } finally {
      asOwner.ui.unmount()
    }
    const after = await watch(owner.token, (v, _w, s) => s.some((x) => x.kind === "live"))
    expect(after.view.tasks.get(proposed.id)?.decision).toMatchObject({ verdict: "approved" })
  })

  test("the screen lists workers, tasks and events, and opens the details of each", async () => {
    const { view, workers } = await watch(
      owner.token,
      (_v, w, s) => s.some((x) => x.kind === "live") && w.length > 0,
    )
    const snap: Snapshot = { view, workers, status: { kind: "live" } }
    const store: Store = { get: () => snap, subscribe: () => () => {} }
    const ui = render(<App store={store} title="Watch Test (watch-test)" />)
    const press = async (key: string): Promise<string> => {
      ui.stdin.write(key)
      await Bun.sleep(60)
      return plain(ui.lastFrame())
    }
    try {
      const main = plain(ui.lastFrame())
      expect(main).toContain("Bunny Warren · Watch Test (watch-test)")
      expect(main).toContain("● live")
      expect(main).toContain("(1 of 1 online)")
      expect(main).toContain("watch-worker")
      expect(main).toMatch(/flaky\s+succeeded\s+try 2/)
      expect(main).toMatch(/broken\s+failed\s+try 1/)
      expect(main).toContain("exit code 2")
      expect(main).toContain("[warren.task.succeeded]")
      expect(main).toContain("🤖 Workers")
      expect(main).toContain("pacing: 1 go, 1 wait")
      expect(main).toMatch(/watch-worker.*· connected \d\d:\d\d:\d\d/)

      // Task panel, first row, details: every attempt with its worker, lease and outcome.
      await press("\t")
      const task = await press("\r")
      expect(task).toContain("Attempts")
      expect(task).toContain("Timeline")
      expect(task).toMatch(/try 1\s+(requeued|failed)/)
      expect(task).toContain(`worker ${workerActor.actor.id.slice(-6)}`)
      expect(task).toContain("lease ")

      // Back, event panel, newest event, details: the stored envelope as JSON.
      await press("\u001b")
      await press("\t")
      await press("\u001b[A")
      const event = await press("\r")
      expect(event).toMatch(/Event #\d+/)
      expect(event).toContain('"correlationId"')
      expect(event).toContain('"actor"')
      // The rest of the envelope is one page down; scrolling stops at the end.
      const rest = await press("\u001b[6~")
      expect(rest).toContain('"payload"')
      expect(await press("\u001b[6~")).toContain('"payload"')
      const back = await press("\u001b")
      expect(back).toContain("Workers")
    } finally {
      ui.unmount()
    }
  })
})
