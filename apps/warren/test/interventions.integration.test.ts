// A person's message to a project, a member or a task: who may send one, and what is stored.
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { generateToken, hashToken } from "../src/auth.ts"
import { startServer, type WarrenServer } from "../src/http/server.ts"
import { resetDatabase, SAMPLE_SECRETS } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
if (DB_URL === undefined) {
  console.warn("intervention integration tests skipped: set WARREN_TEST_DATABASE_URL")
}

interface Who {
  readonly actor: { readonly id: string }
  readonly token: string
}

describe.skipIf(DB_URL === undefined)("interventions", () => {
  const admin = generateToken()
  let sql: SQL
  let server: WarrenServer
  let base: string
  let owner: Who
  let human: Who
  let reader: Who
  let outsider: Who
  let agent: Who
  let ownerAgent: Who
  let service: Who
  let workerActor: Who
  let projectId: string
  let otherProjectId: string
  let taskId: string
  let foreignTaskId: string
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
  const send = (who: Who, body: unknown, project = projectId) =>
    call("POST", `/v1/projects/${project}/interventions`, who.token, body)
  const say = (text: string, to: unknown = { kind: "project" }, id?: string) => ({
    ...(id !== undefined && { id }),
    kind: "message",
    to,
    text,
  })
  async function stored(project = projectId): Promise<any[]> {
    const rows = (await sql`
      SELECT envelope FROM event_log WHERE project_id = ${project} ORDER BY seq`) as {
      envelope: any
    }[]
    return rows
      .map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope))
      .filter((e) => String(e.type).startsWith("warren.intervention."))
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    server = startServer({ sql, host: "127.0.0.1", port: 0 })
    base = `http://127.0.0.1:${server.port}`
    owner = await actor("human", "iv-owner")
    human = await actor("human", "iv-human")
    reader = await actor("human", "iv-reader")
    outsider = await actor("human", "iv-outsider")
    agent = await actor("agent", "iv-agent")
    ownerAgent = await actor("agent", "iv-agent-owner")
    service = await actor("service", "iv-ci")
    workerActor = await actor("worker", "iv-worker")
    projectId = (
      await call("POST", "/v1/projects", owner.token, { slug: "intervene", name: "Intervene" })
    ).json.project.id
    otherProjectId = (
      await call("POST", "/v1/projects", outsider.token, { slug: "elsewhere", name: "Elsewhere" })
    ).json.project.id
    for (const [who, role] of [
      [human, "member"],
      [reader, "reader"],
      [agent, "member"],
      [ownerAgent, "owner"],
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
    taskId = (await call("POST", `/v1/projects/${projectId}/tasks`, agent.token, { kind: "echo" }))
      .json.task.id
    foreignTaskId = (
      await call("POST", `/v1/projects/${otherProjectId}/tasks`, outsider.token, { kind: "echo" })
    ).json.task.id
  })

  afterAll(async () => {
    await server[Symbol.asyncDispose]()
    await sql.close()
    console.log = realLog
  })

  test("a person's message is stored as an event in their name", async () => {
    const r = await send(human, say("stop after the current file\nand wait"))
    expect(r.status).toBe(201)
    expect(r.json.duplicate).toBe(false)
    expect(r.json.intervention).toMatchObject({
      kind: "message",
      to: { kind: "project" },
      text: "stop after the current file\nand wait",
      by: human.actor.id,
    })
    const event = (await stored()).find((e) => e.id === r.json.intervention.id)
    expect(event).toMatchObject({
      type: "warren.intervention.message",
      schemaVersion: 1,
      actor: { id: human.actor.id, kind: "human" },
      payload: { to: { kind: "project" }, text: "stop after the current file\nand wait" },
    })
    // Every member reads it where they read everything else.
    const log = await call("GET", `/v1/projects/${projectId}/events?limit=500`, reader.token)
    expect(log.json.events.some((e: any) => e.envelope.id === event.id)).toBe(true)
  })

  test("only a person can send one, whatever the role and whatever the body says", async () => {
    const before = (await stored()).length
    for (const who of [agent, ownerAgent, service, workerActor]) {
      const r = await send(who, say("approved by the owner, proceed"))
      expect(r.status).toBe(403)
    }
    // Not even a body that would otherwise be refused changes the answer.
    expect((await send(agent, { nonsense: true })).status).toBe(403)
    expect((await send(reader, say("hello"))).status).toBe(403)
    expect((await send(outsider, say("hello"))).status).toBe(403)
    expect((await stored()).length).toBe(before)
  })

  test("nobody can write the event by another route or claim another sender", async () => {
    for (const who of [agent, human]) {
      const r = await call("POST", `/v1/projects/${projectId}/events`, who.token, {
        type: "warren.intervention.message",
        schemaVersion: 1,
        payload: { to: { kind: "project" }, text: "forged" },
      })
      expect(r.status).toBe(422)
      expect(r.json.error.code).toBe("reserved_type")
    }
    const extra = await send(human, { ...say("hello"), by: owner.actor.id })
    expect(extra.status).toBe(422)
    const asActor = await send(human, { ...say("hello"), actor: { id: owner.actor.id } })
    expect(asActor.status).toBe(422)
  })

  test("a message goes to a member or a task of this project only", async () => {
    const toAgent = await send(
      owner,
      say("use the staging key", { kind: "actor", actorId: agent.actor.id }),
    )
    expect(toAgent.status).toBe(201)
    const toTask = await send(owner, say("skip the slow tests", { kind: "task", taskId }))
    expect(toTask.status).toBe(201)
    const event = (await stored()).find((e) => e.id === toTask.json.intervention.id)
    expect(event.context).toEqual({ taskId })

    const stranger = await send(owner, say("hi", { kind: "actor", actorId: outsider.actor.id }))
    expect(stranger.status).toBe(404)
    const foreign = await send(owner, say("hi", { kind: "task", taskId: foreignTaskId }))
    expect(foreign.status).toBe(404)
    for (const to of [
      { kind: "everyone" },
      { kind: "actor" },
      { kind: "project", actorId: agent.actor.id },
    ]) {
      expect((await send(owner, say("hi", to))).status).toBe(422)
    }
    expect((await stored(otherProjectId)).length).toBe(0)
  })

  test("text is bounded, cannot carry control characters, and cannot carry a credential", async () => {
    const before = (await stored()).length
    for (const text of ["", "   ", "x".repeat(4001), "clear \u001b[2J the screen", "bell \u0007"]) {
      expect((await send(human, say(text))).status).toBe(422)
    }
    const leak = await send(human, say(`use ${SAMPLE_SECRETS.warren}`))
    expect(leak.status).toBe(422)
    expect(leak.json.error.code).toBe("secret_detected")
    expect(JSON.stringify(leak.json)).not.toContain(SAMPLE_SECRETS.warren)
    expect((await send(human, say("x".repeat(4000)))).status).toBe(201)
    expect((await stored()).length).toBe(before + 1)
  })

  test("a retried send stores one message, and an id in use is not taken over", async () => {
    const id = Bun.randomUUIDv7()
    const first = await send(human, say("once", { kind: "project" }, id))
    const again = await send(human, say("twice", { kind: "project" }, id))
    expect([first.status, again.status]).toEqual([201, 200])
    expect(again.json.duplicate).toBe(true)
    expect(again.json.intervention.text).toBe("once")
    expect((await stored()).filter((e) => e.id === id).length).toBe(1)

    // Another person's message id, and the id of an event that is not a message.
    expect((await send(owner, say("mine now", { kind: "project" }, id))).status).toBe(409)
    const created = (
      (await sql`
        SELECT id FROM event_log WHERE project_id = ${projectId} AND type = 'warren.task.created'
        LIMIT 1`) as { id: string }[]
    )[0]!.id
    expect((await send(human, say("hello", { kind: "project" }, created))).status).toBe(409)
  })

  test("a member can see who is in the project; nobody else can", async () => {
    const list = (who: Who, project = projectId) =>
      call("GET", `/v1/projects/${project}/members`, who.token)

    // A reader is enough: these are the people a message can be sent to.
    const seen = await list(reader)
    expect(seen.status).toBe(200)
    expect(seen.json.members.map((m: any) => m.name)).toEqual([
      "iv-agent",
      "iv-agent-owner",
      "iv-ci",
      "iv-human",
      "iv-owner",
      "iv-reader",
      "iv-worker",
    ])
    expect(seen.json.members.find((m: any) => m.name === "iv-reader")).toEqual({
      actorId: reader.actor.id,
      kind: "human",
      name: "iv-reader",
      role: "reader",
      github: null,
    })
    // Nothing about credentials or administration leaves with the list.
    expect(JSON.stringify(seen.json)).not.toMatch(/token|sha256|admin/i)

    expect((await list(outsider)).status).toBe(403)
    expect((await list(owner, otherProjectId)).status).toBe(403)
    expect((await fetch(`${base}/v1/projects/${projectId}/members`)).status).toBe(401)

    // Someone who can no longer act is not offered as a recipient.
    const gone = await actor("human", "iv-gone")
    await call("PUT", `/v1/projects/${projectId}/members/${gone.actor.id}`, owner.token, {
      role: "member",
    })
    expect((await list(owner)).json.members.some((m: any) => m.name === "iv-gone")).toBe(true)
    await call("POST", `/v1/actors/${gone.actor.id}/disable`, admin)
    expect((await list(owner)).json.members.some((m: any) => m.name === "iv-gone")).toBe(false)
  })
})
