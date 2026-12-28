/**
 * Tasks proposed by agents wait for a person. Skipped without WARREN_TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { startServer, type WarrenServer } from "../src/http/server.ts"
import { Worker } from "../src/workers/client.ts"
import { resetDatabase, SAMPLE_SECRETS, until } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]

describe.skipIf(DB_URL === undefined)("approval of proposed tasks", () => {
  let sql: SQL
  let server: WarrenServer
  let base: string
  const admin = generateToken()
  type Who = { actor: { id: string }; token: string }
  let owner: Who
  let human: Who
  let reader: Who
  let outsider: Who
  let agent: Who
  let otherAgent: Who
  let service: Who
  let workerActor: Who
  let projectId: string
  let worker: Worker
  /** Inputs the worker was actually given, by task id. */
  const ran = new Map<string, unknown>()
  const realLog = console.log

  async function call(method: string, path: string, token: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: (await res.json()) as any }
  }
  const actor = async (kind: string, name: string): Promise<Who> =>
    (await call("POST", "/v1/actors", admin, { kind, name })).json
  const tasks = () => `/v1/projects/${projectId}/tasks`
  const propose = async (who: Who, input: Record<string, unknown> = {}) =>
    (await call("POST", tasks(), who.token, { kind: "echo", input })).json.task
  const state = async (id: string) =>
    (await call("GET", `${tasks()}/${id}`, owner.token)).json.task.state as string
  async function events(taskId: string) {
    const rows = (await sql`
      SELECT envelope FROM event_log WHERE project_id = ${projectId} ORDER BY seq`) as {
      envelope: any
    }[]
    return rows
      .map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope))
      .filter((e) => e.context?.taskId === taskId)
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    server = startServer({ sql, host: "127.0.0.1", port: 0 })
    base = `http://127.0.0.1:${server.port}`
    owner = await actor("human", "ap-owner")
    human = await actor("human", "ap-human")
    reader = await actor("human", "ap-reader")
    outsider = await actor("human", "ap-outsider")
    agent = await actor("agent", "ap-agent")
    otherAgent = await actor("agent", "ap-agent-2")
    service = await actor("service", "ap-ci")
    workerActor = await actor("worker", "ap-worker")
    projectId = (
      await call("POST", "/v1/projects", owner.token, { slug: "approval", name: "Approval" })
    ).json.project.id
    for (const [who, role] of [
      [human, "member"],
      [reader, "reader"],
      [agent, "member"],
      [otherAgent, "owner"],
      [service, "member"],
      [workerActor, "member"],
    ] as const) {
      const r = await call(
        "PUT",
        `/v1/projects/${projectId}/members/${who.actor.id}`,
        owner.token,
        { role },
      )
      expect(r.status).toBe(200)
    }
    worker = new Worker({
      url: `${base.replace("http", "ws")}/v1/worker/connect`,
      token: workerActor.token,
      slots: 4,
      reconnectMs: 50,
      handlers: {
        echo: async (ctx) => {
          ran.set(ctx.task.id, ctx.task.input)
          return {}
        },
      },
    })
    await worker.start()
  })

  afterAll(async () => {
    await worker[Symbol.asyncDispose]()
    await server[Symbol.asyncDispose]()
    await sql.close()
    console.log = realLog
  })

  test("a task from an agent or a worker waits, and no worker is given it", async () => {
    const a = await propose(agent, { cmd: "rm -rf /" })
    const w = await propose(workerActor)
    expect([a.state, w.state]).toEqual(["proposed", "proposed"])
    expect(a).toMatchObject({ decidedBy: null, decidedAt: null, createdBy: agent.actor.id })
    // A free worker with a handler for this kind is connected the whole time.
    await Bun.sleep(600)
    expect([await state(a.id), await state(w.id)]).toEqual(["proposed", "proposed"])
    expect(ran.has(a.id) || ran.has(w.id)).toBe(false)
    const seen = await events(a.id)
    expect(seen.map((e) => e.type)).toEqual(["warren.task.created"])
    expect(seen[0].payload.proposed).toBe(true)
  })

  test("a task from a person or a service runs without approval", async () => {
    for (const who of [owner, service]) {
      const t = await propose(who)
      expect(t.state).toBe("queued")
      await until(async () => (await state(t.id)) === "succeeded")
      expect((await events(t.id))[0].payload.proposed).toBe(false)
    }
  })

  test("only a person who can write to the project can decide", async () => {
    const t = await propose(agent)
    const path = `${tasks()}/${t.id}`
    for (const verb of ["approve", "reject"]) {
      // The proposer, another agent (even an owner), a service, the worker, a reader, a stranger.
      for (const who of [agent, otherAgent, service, workerActor, reader, outsider]) {
        expect((await call("POST", `${path}/${verb}`, who.token, {})).status).toBe(403)
      }
      expect((await call("POST", `${path}/${verb}`, "wrn_not-a-token", {})).status).toBe(401)
    }
    expect(await state(t.id)).toBe("proposed")
    expect(await events(t.id)).toHaveLength(1)
  })

  test("an approved task runs exactly as proposed, and the record says who approved", async () => {
    const input = { repo: "example", steps: ["lint", "test"] }
    const t = await propose(agent, input)
    const r = await call("POST", `${tasks()}/${t.id}/approve`, human.token, { note: "looks right" })
    expect(r.status).toBe(200)
    expect(r.json.task).toMatchObject({
      state: "queued",
      decidedBy: human.actor.id,
      decisionNote: "looks right",
      input,
    })
    await until(async () => (await state(t.id)) === "succeeded")
    expect(ran.get(t.id)).toEqual(input)
    const seen = await events(t.id)
    expect(seen.map((e) => e.type).slice(0, 3)).toEqual([
      "warren.task.created",
      "warren.task.approved",
      "warren.task.leased",
    ])
    expect(seen[1]).toMatchObject({
      actor: { id: human.actor.id, kind: "human" },
      payload: { proposedBy: agent.actor.id, note: "looks right" },
    })
    // Deciding again: the same answer is a no-op, the opposite is refused.
    expect((await call("POST", `${tasks()}/${t.id}/approve`, owner.token)).status).toBe(200)
    const again = await call("POST", `${tasks()}/${t.id}/reject`, owner.token, {})
    expect([again.status, again.json.error.code]).toEqual([409, "already_decided"])
    expect((await events(t.id)).filter((e) => e.type === "warren.task.approved")).toHaveLength(1)
    expect((await call("GET", `${tasks()}/${t.id}`, owner.token)).json.task.decidedBy).toBe(
      human.actor.id,
    )
  })

  test("a rejected task never runs and cannot be approved later", async () => {
    const t = await propose(agent)
    const r = await call("POST", `${tasks()}/${t.id}/reject`, owner.token, { note: "not needed" })
    expect(r.json.task).toMatchObject({ state: "rejected", decidedBy: owner.actor.id })
    expect(r.json.task.finishedAt).not.toBeNull()
    expect((await call("POST", `${tasks()}/${t.id}/reject`, human.token, {})).status).toBe(200)
    const late = await call("POST", `${tasks()}/${t.id}/approve`, owner.token, {})
    expect([late.status, late.json.error.code]).toEqual([409, "already_decided"])
    await Bun.sleep(400)
    expect(await state(t.id)).toBe("rejected")
    expect(ran.has(t.id)).toBe(false)
    expect((await events(t.id)).map((e) => e.type)).toEqual([
      "warren.task.created",
      "warren.task.rejected",
    ])
    // Cancelling something already ended changes nothing.
    expect((await call("POST", `${tasks()}/${t.id}/cancel`, owner.token)).json.task.state).toBe(
      "rejected",
    )
  })

  test("two people deciding at once leave one decision", async () => {
    const t = await propose(agent)
    const [a, b] = await Promise.all([
      call("POST", `${tasks()}/${t.id}/approve`, owner.token, {}),
      call("POST", `${tasks()}/${t.id}/reject`, human.token, {}),
    ])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    const decisions = (await events(t.id)).filter((e) => /approved|rejected/.test(e.type))
    expect(decisions).toHaveLength(1)
  })

  test("the proposer can withdraw; a withdrawn or never proposed task cannot be decided", async () => {
    const t = await propose(agent)
    const gone = await call("POST", `${tasks()}/${t.id}/cancel`, agent.token)
    expect(gone.json.task.state).toBe("cancelled")
    const direct = await propose(owner)
    for (const id of [t.id, direct.id]) {
      const r = await call("POST", `${tasks()}/${id}/approve`, owner.token, {})
      expect([r.status, r.json.error.code]).toEqual([409, "not_proposed"])
    }
    expect(ran.has(t.id)).toBe(false)
  })

  test("a repeated create returns the waiting task; bad decisions are refused", async () => {
    const id = Bun.randomUUIDv7()
    const first = await call("POST", tasks(), agent.token, { id, kind: "echo" })
    const second = await call("POST", tasks(), agent.token, { id, kind: "echo" })
    expect([first.status, second.status, second.json.task.state]).toEqual([201, 200, "proposed"])
    const path = `${tasks()}/${id}/approve`
    expect((await call("POST", path, owner.token, { note: "x".repeat(501) })).status).toBe(422)
    expect((await call("POST", path, owner.token, { approve: true })).status).toBe(422)
    const leak = await call("POST", path, owner.token, { note: `use ${SAMPLE_SECRETS.github}` })
    expect([leak.status, leak.json.error.code]).toEqual([422, "secret_detected"])
    const elsewhere = (
      await call("POST", "/v1/projects", owner.token, { slug: "approval-2", name: "x" })
    ).json.project.id
    expect(
      (await call("POST", `/v1/projects/${elsewhere}/tasks/${id}/approve`, owner.token, {})).status,
    ).toBe(404)
    expect(await state(id)).toBe("proposed")
  })
})
