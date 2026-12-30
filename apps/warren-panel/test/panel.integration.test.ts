/**
 * The panel's client and session against a real Warren that lists the panel's origin:
 * reading, a person's decision, and a message. Skipped unless WARREN_TEST_DATABASE_URL is set.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../../warren/src/auth.ts"
import { ensureBootstrapAdmin } from "../../warren/src/bootstrap.ts"
import { startServer, type WarrenServer } from "../../warren/src/http/server.ts"
import { resetDatabase } from "../../warren/test/helpers.ts"
import { ApiError, PanelClient, reachable } from "../src/client.ts"
import { Session } from "../src/session.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
if (DB_URL === undefined) {
  console.warn("panel integration tests skipped: set WARREN_TEST_DATABASE_URL")
}

const PANEL_ORIGIN = "http://127.0.0.1:2999"

describe.skipIf(DB_URL === undefined)("warren-panel", () => {
  const admin = generateToken()
  let sql: SQL
  let server: WarrenServer
  let base: string
  let person: { actor: { id: string }; token: string }
  let reader: { actor: { id: string }; token: string }
  let agent: { actor: { id: string }; token: string }
  let projectId: string
  const realLog = console.log

  async function call(method: string, path: string, token: string, body?: unknown): Promise<any> {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return res.json()
  }

  async function until(check: () => boolean, ms = 10_000): Promise<void> {
    const deadline = Date.now() + ms
    while (!check()) {
      if (Date.now() > deadline) throw new Error("condition not met in time")
      await Bun.sleep(20)
    }
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    server = startServer({ sql, host: "127.0.0.1", port: 0, corsOrigins: [PANEL_ORIGIN] })
    base = `http://127.0.0.1:${server.port}`
    person = await call("POST", "/v1/actors", admin, { kind: "human", name: "panel-person" })
    reader = await call("POST", "/v1/actors", admin, { kind: "human", name: "panel-reader" })
    agent = await call("POST", "/v1/actors", admin, { kind: "agent", name: "panel-agent" })
    projectId = (await call("POST", "/v1/projects", person.token, { slug: "panel", name: "Panel" }))
      .project.id
    for (const [who, role] of [
      [reader, "reader"],
      [agent, "member"],
    ] as const) {
      await call("PUT", `/v1/projects/${projectId}/members/${who.actor.id}`, person.token, { role })
    }
  })

  afterAll(async () => {
    await server[Symbol.asyncDispose]()
    await sql.close()
    console.log = realLog
  })

  test("the page's origin is the one Warren lets read", async () => {
    const res = await fetch(`${base}/healthz`, { headers: { origin: PANEL_ORIGIN } })
    expect(res.headers.get("access-control-allow-origin")).toBe(PANEL_ORIGIN)
    expect(await reachable(base)).toBe(true)
  })

  test("a person watches a proposed task, approves it and sends a message", async () => {
    const client = new PanelClient(base, person.token)
    expect((await client.project(projectId)).slug).toBe("panel")

    using session = new Session({ client, projectId, intervalMs: 50 })
    void session.start()
    const proposed = (
      await call("POST", `/v1/projects/${projectId}/tasks`, agent.token, {
        kind: "echo",
        input: { say: "hi" },
      })
    ).task
    const task = () => session.getSnapshot().view.tasks.get(proposed.id)
    await until(() => task()?.state === "proposed")

    expect((await client.task(projectId, proposed.id)).input).toEqual({ say: "hi" })
    await client.decide(projectId, proposed.id, "approve", "looks right")
    await until(() => task()?.state === "queued")
    expect(task()?.decision).toMatchObject({ verdict: "approved", note: "looks right" })

    const id = Bun.randomUUIDv7()
    const to = { kind: "task", taskId: proposed.id } as const
    const sent = await client.sendMessage(projectId, { id, to, text: "skip the slow tests" })
    expect(sent).toMatchObject({ id, by: person.actor.id })
    // Sending again after a lost answer stores nothing new.
    expect((await client.sendMessage(projectId, { id, to, text: "skip the slow tests" })).id).toBe(
      id,
    )
    await until(() => session.getSnapshot().view.feed.some((l) => l.envelope.id === id))
    const feed = session.getSnapshot().view.feed
    expect(feed.filter((l) => l.envelope.id === id)).toHaveLength(1)
    expect(feed.filter((l) => l.byPerson).map((l) => l.type)).toEqual([
      "warren.task.approved",
      "warren.intervention.message",
    ])

    await client.cancel(projectId, proposed.id)
    await until(() => task()?.state === "cancelled")
  })

  test("a reader watches but cannot step in", async () => {
    const client = new PanelClient(base, reader.token)
    // The names to choose recipients from are readable with any membership.
    expect((await client.members(projectId)).map((m) => [m.name, m.kind, m.role])).toEqual([
      ["panel-agent", "agent", "member"],
      ["panel-person", "human", "owner"],
      ["panel-reader", "human", "reader"],
    ])
    expect((await client.events(projectId, "0", 500)).events.length).toBeGreaterThan(0)
    const refused = await client
      .sendMessage(projectId, { id: Bun.randomUUIDv7(), to: { kind: "project" }, text: "hello" })
      .catch((e: unknown) => e)
    expect(refused).toBeInstanceOf(ApiError)
    expect((refused as ApiError).status).toBe(403)
  })

  test("a wrong token stops the session for good", async () => {
    const client = new PanelClient(base, generateToken())
    using session = new Session({ client, projectId, intervalMs: 50 })
    await session.start()
    expect(session.getSnapshot().status).toEqual({
      kind: "stopped",
      reason: "the token was refused",
    })
  })
})
