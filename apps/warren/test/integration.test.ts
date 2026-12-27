/**
 * Runs against a real PostgreSQL and NATS JetStream. Skipped unless
 * WARREN_TEST_DATABASE_URL and WARREN_TEST_NATS_URL are set (see .env.example).
 * The database is truncated, so its name must end in `_test`.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { buildEnvelope, type Envelope } from "../src/domain/envelope.ts"
import { type Broker, openBroker, publishEnvelope } from "../src/events/broker.ts"
import { retryDeadEvents, startConsumer } from "../src/events/consume.ts"
import { appendEvent } from "../src/events/publish.ts"
import { relayOnce, replay } from "../src/events/relay.ts"
import { createApp } from "../src/http/app.ts"
import { resetDatabase } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
const NATS_URL = process.env["WARREN_TEST_NATS_URL"]
const enabled = DB_URL !== undefined && NATS_URL !== undefined
if (!enabled) {
  console.warn("integration tests skipped: set WARREN_TEST_DATABASE_URL and WARREN_TEST_NATS_URL")
}

const run = Math.random().toString(36).slice(2, 10)

async function until(check: () => boolean | Promise<boolean>, ms = 10_000): Promise<void> {
  const deadline = Date.now() + ms
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("condition not met in time")
    await Bun.sleep(25)
  }
}

describe.skipIf(!enabled)("integration", () => {
  let sql: SQL
  let broker: Broker
  let app: (req: Request) => Promise<Response>
  const adminToken = generateToken()

  async function call(
    method: string,
    path: string,
    token: string | null,
    body?: unknown,
  ): Promise<{ status: number; json: any }> {
    const res = await app(
      new Request(`http://warren${path}`, {
        method,
        headers: token === null ? {} : { authorization: `Bearer ${token}` },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    )
    return { status: res.status, json: await res.json() }
  }

  async function newActor(kind = "agent"): Promise<{ id: string; token: string }> {
    const name = `${kind}-${Bun.randomUUIDv7().slice(-12)}`
    const r = await call("POST", "/v1/actors", adminToken, { kind, name })
    expect(r.status).toBe(201)
    return { id: r.json.actor.id, token: r.json.token }
  }

  async function newProject(token: string): Promise<string> {
    const slug = `p-${Bun.randomUUIDv7().slice(-12)}`
    const r = await call("POST", "/v1/projects", token, { slug, name: "Test" })
    expect(r.status).toBe(201)
    return r.json.project.id
  }

  async function streamMessages(): Promise<number> {
    return (await broker.jsm.streams.info(broker.stream)).state.messages
  }

  async function pending(): Promise<number> {
    const rows = await sql`SELECT count(*)::int AS n FROM outbox WHERE published_at IS NULL`
    return (rows[0] as { n: number }).n
  }

  async function drain(): Promise<void> {
    while ((await relayOnce(sql, broker)) > 0) {
      /* keep going */
    }
  }

  beforeAll(async () => {
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(adminToken))
    broker = await openBroker({
      url: NATS_URL!,
      user: process.env["WARREN_NATS_USER"] ?? "warren",
      password: process.env["WARREN_NATS_PASSWORD"] ?? "",
      stream: `WARREN_TEST_${run}`,
      subjectPrefix: `wt${run}`,
    })
    app = createApp({ sql })
  })

  afterAll(async () => {
    await broker?.jsm.streams.delete(broker.stream)
    await broker?.[Symbol.asyncDispose]()
    await sql?.close()
  })

  test("migrating twice applies nothing the second time", async () => {
    const { migrate } = await import("../src/db/migrate.ts")
    const again = await migrate(sql)
    expect(again.applied).toEqual([])
    expect(again.skipped).toContain("0001_foundation.sql")
    expect(again.skipped).toContain("0002_workers_tasks.sql")
  })

  test("bootstrap admin is repeatable", async () => {
    await ensureBootstrapAdmin(sql, hashToken(adminToken))
    const rows = await sql`SELECT count(*)::int AS n FROM actor WHERE name = 'bootstrap-admin'`
    expect((rows[0] as { n: number }).n).toBe(1)
  })

  describe("authentication and authorization", () => {
    test("no token and unknown token are both 401", async () => {
      expect((await call("POST", "/v1/projects", null, {})).status).toBe(401)
      const ready = await call("GET", "/readyz", null)
      expect(ready.json.outbox).toEqual({
        pending: expect.any(Number),
        oldestSeconds: expect.any(Number),
      })
      expect((await call("POST", "/v1/projects", generateToken(), {})).status).toBe(401)
    })

    test("revoked and expired tokens are 401", async () => {
      const a = await newActor()
      await sql`UPDATE actor_token SET revoked_at = now() WHERE actor_id = ${a.id}`
      expect((await call("POST", "/v1/projects", a.token, {})).status).toBe(401)
      const b = await newActor()
      await sql`UPDATE actor_token SET expires_at = now() - interval '1 second'
                WHERE actor_id = ${b.id}`
      expect((await call("POST", "/v1/projects", b.token, {})).status).toBe(401)
    })

    test("rotating a token: the new one works, the old ones stop when asked", async () => {
      const a = await newActor()
      const works = async (token: string) =>
        (await call("POST", "/v1/projects", token, {})).status !== 401
      const kept = await call("POST", `/v1/actors/${a.id}/tokens`, a.token, {})
      expect([kept.status, kept.json.revokedTokens, kept.json.expiresAt]).toEqual([201, 0, null])
      expect([await works(a.token), await works(kept.json.token)]).toEqual([true, true])
      const rotated = await call("POST", `/v1/actors/${a.id}/tokens`, kept.json.token, {
        revokeOthers: true,
        expiresInSeconds: 3600,
      })
      expect(rotated.json.revokedTokens).toBe(2)
      expect(new Date(rotated.json.expiresAt).getTime()).toBeGreaterThan(Date.now() + 3_500_000)
      expect([
        await works(a.token),
        await works(kept.json.token),
        await works(rotated.json.token),
      ]).toEqual([false, false, true])
      // Only the hash is stored.
      const rows = await sql`SELECT token_sha256 FROM actor_token WHERE actor_id = ${a.id}`
      expect(rows.map((r: any) => r.token_sha256)).toContain(hashToken(rotated.json.token))
      expect(JSON.stringify(rows)).not.toContain(rotated.json.token)
    })

    test("tokens are issued by an admin or the actor itself, nobody else", async () => {
      const a = await newActor()
      const b = await newActor()
      expect((await call("POST", `/v1/actors/${a.id}/tokens`, b.token, {})).status).toBe(403)
      const byAdmin = await call("POST", `/v1/actors/${a.id}/tokens`, adminToken, {})
      expect(byAdmin.status).toBe(201)
      expect(
        (await call("POST", `/v1/actors/${Bun.randomUUIDv7()}/tokens`, adminToken, {})).status,
      ).toBe(404)
      expect(
        (await call("POST", `/v1/actors/${a.id}/tokens`, adminToken, { expiresInSeconds: 5 }))
          .status,
      ).toBe(422)
    })

    test("a disabled actor cannot authenticate or get a new token", async () => {
      const a = await newActor()
      const b = await newActor()
      expect((await call("POST", `/v1/actors/${a.id}/disable`, b.token)).status).toBe(403)
      expect((await call("POST", `/v1/actors/${a.id}/disable`, adminToken)).status).toBe(200)
      expect((await call("POST", `/v1/actors/${a.id}/disable`, adminToken)).status).toBe(200)
      expect((await call("POST", "/v1/projects", a.token, {})).status).toBe(401)
      expect((await call("POST", `/v1/actors/${a.id}/tokens`, adminToken, {})).status).toBe(404)
    })

    test("only admins create actors", async () => {
      const a = await newActor()
      const r = await call("POST", "/v1/actors", a.token, { kind: "agent", name: "nope-x" })
      expect(r.status).toBe(403)
    })

    test("an actor outside the project gets 403, admin included", async () => {
      const owner = await newActor("human")
      const outsider = await newActor()
      const projectId = await newProject(owner.token)
      const event = { type: "test.run.finished", schemaVersion: 1, payload: {} }
      for (const token of [outsider.token, adminToken]) {
        expect((await call("GET", `/v1/projects/${projectId}`, token)).status).toBe(403)
        expect((await call("GET", `/v1/projects/${projectId}/events`, token)).status).toBe(403)
        expect((await call("POST", `/v1/projects/${projectId}/events`, token, event)).status).toBe(
          403,
        )
      }
    })

    test("a reader can read but not write; only owners manage members", async () => {
      const owner = await newActor("human")
      const reader = await newActor()
      const projectId = await newProject(owner.token)
      const put = (token: string, actorId: string, role: string) =>
        call("PUT", `/v1/projects/${projectId}/members/${actorId}`, token, { role })
      expect((await put(owner.token, reader.id, "reader")).status).toBe(200)
      expect((await call("GET", `/v1/projects/${projectId}/events`, reader.token)).status).toBe(200)
      const event = { type: "test.run.finished", schemaVersion: 1, payload: {} }
      expect(
        (await call("POST", `/v1/projects/${projectId}/events`, reader.token, event)).status,
      ).toBe(403)
      expect((await put(reader.token, reader.id, "owner")).status).toBe(403)
    })

    test("the last owner cannot be demoted", async () => {
      const owner = await newActor("human")
      const projectId = await newProject(owner.token)
      const r = await call("PUT", `/v1/projects/${projectId}/members/${owner.id}`, owner.token, {
        role: "reader",
      })
      expect(r.status).toBe(409)
    })

    test("clients cannot emit reserved warren.* events", async () => {
      const owner = await newActor("human")
      const projectId = await newProject(owner.token)
      const r = await call("POST", `/v1/projects/${projectId}/events`, owner.token, {
        type: "warren.membership.set",
        schemaVersion: 1,
        payload: {},
      })
      expect(r.status).toBe(422)
    })
  })

  describe("idempotency", () => {
    test("creating the same project twice returns the first one", async () => {
      const owner = await newActor("human")
      const slug = `same-${run}`
      const first = await call("POST", "/v1/projects", owner.token, { slug, name: "A" })
      const second = await call("POST", "/v1/projects", owner.token, { slug, name: "B" })
      expect(first.status).toBe(201)
      expect(second.status).toBe(200)
      expect(second.json.project.id).toBe(first.json.project.id)
      const other = await newActor()
      expect((await call("POST", "/v1/projects", other.token, { slug, name: "C" })).status).toBe(
        409,
      )
    })

    test("the same event posted twice is stored once", async () => {
      const owner = await newActor("human")
      const projectId = await newProject(owner.token)
      const id = Bun.randomUUIDv7()
      const event = { id, type: "test.run.finished", schemaVersion: 1, payload: { passed: 10 } }
      const first = await call("POST", `/v1/projects/${projectId}/events`, owner.token, event)
      const second = await call("POST", `/v1/projects/${projectId}/events`, owner.token, {
        ...event,
        payload: { passed: 99 },
      })
      expect(first.status).toBe(201)
      expect(second.status).toBe(200)
      expect(second.json.duplicate).toBe(true)
      expect(second.json.event.payload).toEqual({ passed: 10 })
      const rows = await sql`SELECT count(*)::int AS n FROM event_log WHERE id = ${id}`
      expect((rows[0] as { n: number }).n).toBe(1)
      const queued = await sql`
        SELECT count(*)::int AS n FROM outbox o JOIN event_log e USING (seq) WHERE e.id = ${id}`
      expect((queued[0] as { n: number }).n).toBe(1)
    })

    test("an event id cannot be reused in another project", async () => {
      const owner = await newActor("human")
      const p1 = await newProject(owner.token)
      const p2 = await newProject(owner.token)
      const event = { id: Bun.randomUUIDv7(), type: "a.b", schemaVersion: 1, payload: {} }
      expect((await call("POST", `/v1/projects/${p1}/events`, owner.token, event)).status).toBe(201)
      expect((await call("POST", `/v1/projects/${p2}/events`, owner.token, event)).status).toBe(409)
    })

    test("event_log rejects update and delete", async () => {
      const owner = await newActor("human")
      await newProject(owner.token)
      await expect(sql`UPDATE event_log SET type = 'x.y'`.then()).rejects.toThrow(/append-only/)
      await expect(sql`DELETE FROM event_log`.then()).rejects.toThrow(/append-only/)
    })

    test("events page in order with a cursor", async () => {
      const owner = await newActor("human")
      const projectId = await newProject(owner.token)
      for (let i = 0; i < 5; i++) {
        await call("POST", `/v1/projects/${projectId}/events`, owner.token, {
          type: "bench.sample.recorded",
          schemaVersion: 1,
          payload: { i },
        })
      }
      const page1 = await call("GET", `/v1/projects/${projectId}/events?limit=3`, owner.token)
      const page2 = await call(
        "GET",
        `/v1/projects/${projectId}/events?limit=10&after=${page1.json.next}`,
        owner.token,
      )
      const types = [...page1.json.events, ...page2.json.events].map(
        (e: { envelope: Envelope }) => e.envelope.type,
      )
      expect(types).toEqual(["warren.project.created", ...Array(5).fill("bench.sample.recorded")])
      const sample = page2.json.events.at(-1).envelope as Envelope
      expect(sample.payload).toEqual({ i: 4 })
      expect(sample.actor).toEqual({ id: owner.id, kind: "human" })
    })
  })

  describe("outbox relay", () => {
    test("events accepted with no broker wait in the outbox and drain later", async () => {
      await drain()
      const owner = await newActor("human")
      const projectId = await newProject(owner.token)
      for (let i = 0; i < 3; i++) {
        const r = await call("POST", `/v1/projects/${projectId}/events`, owner.token, {
          type: "build.step.finished",
          schemaVersion: 1,
          payload: { i },
        })
        expect(r.status).toBe(201)
      }
      expect(await pending()).toBe(4) // project.created + 3
      const before = await streamMessages()
      await drain()
      expect(await pending()).toBe(0)
      expect((await streamMessages()) - before).toBe(4)
    })

    test("a relay that died after publishing does not duplicate on retry", async () => {
      await drain()
      const owner = await newActor("human")
      const projectId = await newProject(owner.token)
      await drain()
      const envelope = buildEnvelope(
        { type: "test.run.finished", schemaVersion: 1, payload: {} },
        { projectId, actor: { id: owner.id, kind: "human" } },
      )
      await sql.begin((tx) => appendEvent(tx, envelope))
      const before = await streamMessages()
      // Published, but the process died before marking the outbox row.
      await publishEnvelope(broker, envelope)
      expect(await pending()).toBe(1)
      await drain()
      expect(await pending()).toBe(0)
      expect((await streamMessages()) - before).toBe(1)
    })

    test("concurrent relays publish each event once", async () => {
      await drain()
      const owner = await newActor("human")
      const projectId = await newProject(owner.token)
      for (let i = 0; i < 20; i++) {
        await call("POST", `/v1/projects/${projectId}/events`, owner.token, {
          type: "bench.sample.recorded",
          schemaVersion: 1,
          payload: { i },
        })
      }
      const before = await streamMessages()
      await Promise.all([relayOnce(sql, broker), relayOnce(sql, broker), relayOnce(sql, broker)])
      await drain()
      expect((await streamMessages()) - before).toBe(21)
    })
  })

  describe("consumers", () => {
    async function seed(): Promise<{ projectId: string; envelope: Envelope }> {
      const owner = await newActor("human")
      const projectId = await newProject(owner.token)
      const envelope = buildEnvelope(
        { type: "test.run.finished", schemaVersion: 1, payload: { passed: 3 } },
        { projectId, actor: { id: owner.id, kind: "human" } },
      )
      await sql.begin((tx) => appendEvent(tx, envelope))
      return { projectId, envelope }
    }

    test("a redelivered event causes one side effect", async () => {
      const { projectId, envelope } = await seed()
      const seen: string[] = []
      await using _c = await startConsumer(sql, broker, {
        name: `dedupe-${run}`,
        filter: `${projectId}.test.>`,
        handler: async (e) => void seen.push(e.id),
      })
      await drain()
      await until(() => seen.length === 1)
      // Same event again as a new broker message (no message id, so the broker keeps it).
      const { pack } = await import("msgpackr")
      await broker.js.publish(
        `${broker.subjectPrefix}.v1.${projectId}.test.run.finished`,
        pack(envelope),
      )
      await broker.js.publish(
        `${broker.subjectPrefix}.v1.${projectId}.test.run.finished`,
        pack(envelope),
      )
      const info = () => broker.jsm.consumers.info(broker.stream, `dedupe-${run}`)
      await until(async () => {
        const i = await info()
        return i.num_pending === 0 && i.num_ack_pending === 0
      })
      expect(seen).toEqual([envelope.id])
    })

    test("two independent consumers each handle the event once", async () => {
      const { projectId, envelope } = await seed()
      const a: string[] = []
      const b: string[] = []
      await using _a = await startConsumer(sql, broker, {
        name: `fan-a-${run}`,
        filter: `${projectId}.test.>`,
        handler: async (e) => void a.push(e.id),
      })
      await using _b = await startConsumer(sql, broker, {
        name: `fan-b-${run}`,
        filter: `${projectId}.test.>`,
        handler: async (e) => void b.push(e.id),
      })
      await drain()
      await until(() => a.length === 1 && b.length === 1)
      expect(a).toEqual([envelope.id])
      expect(b).toEqual([envelope.id])
    })

    test("a failing handler is retried and its writes are not kept twice", async () => {
      const { projectId, envelope } = await seed()
      const name = `retry-${run}`
      let attempts = 0
      await using _c = await startConsumer(sql, broker, {
        name,
        filter: `${projectId}.test.>`,
        handler: async () => {
          attempts++
          if (attempts === 1) throw new Error("boom")
        },
      })
      await drain()
      await until(() => attempts === 2)
      await until(async () => {
        const rows = await sql`
          SELECT 1 FROM processed_event WHERE consumer = ${name} AND event_id = ${envelope.id}`
        return rows.length === 1
      })
      expect(attempts).toBe(2)
    })

    test("a consumer created later receives the project's history", async () => {
      const { projectId, envelope } = await seed()
      await drain()
      const seen: string[] = []
      await using _c = await startConsumer(sql, broker, {
        name: `late-${run}`,
        filter: `${projectId}.>`,
        handler: async (e) => void seen.push(e.type),
      })
      await until(() => seen.length === 2)
      expect(seen).toEqual(["warren.project.created", envelope.type])
    })

    test("replay republishes stored events; consumers that handled them skip them", async () => {
      const { projectId, envelope } = await seed()
      const old: string[] = []
      await using _old = await startConsumer(sql, broker, {
        name: `replay-old-${run}`,
        filter: `${projectId}.test.>`,
        handler: async (e) => void old.push(e.id),
      })
      await drain()
      await until(() => old.length === 1)
      // The stream loses the project's messages, as if it had been recreated.
      await broker.jsm.streams.purge(broker.stream, {
        filter: `${broker.subjectPrefix}.v1.${projectId}.>`,
      })
      // Outside the broker's duplicate window in real life; here the purge alone is not
      // enough to make it forget message ids, so bypass them the way a late replay would.
      expect(await replay(sql, { projectId })).toBe(2)
      expect(await pending()).toBe(2)
      await sql`UPDATE outbox SET published_at = now() WHERE published_at IS NULL`
      const { pack } = await import("msgpackr")
      await broker.js.publish(
        `${broker.subjectPrefix}.v1.${projectId}.test.run.finished`,
        pack(envelope),
      )
      const fresh: string[] = []
      await using _fresh = await startConsumer(sql, broker, {
        name: `replay-new-${run}`,
        filter: `${projectId}.test.>`,
        handler: async (e) => void fresh.push(e.id),
      })
      await until(() => fresh.length === 1)
      await Bun.sleep(200)
      expect(fresh).toEqual([envelope.id])
      expect(old).toEqual([envelope.id])
    })

    test("an event that keeps failing is set aside and does not block later events", async () => {
      const { projectId, envelope } = await seed()
      const name = `dead-${run}`
      const handled: string[] = []
      let poisonAttempts = 0
      let healed = false
      await using _c = await startConsumer(sql, broker, {
        name,
        filter: `${projectId}.test.>`,
        maxDeliveries: 3,
        retryDelayMs: 50,
        handler: async (e) => {
          if (e.id === envelope.id && !healed) {
            poisonAttempts++
            throw new Error("cannot handle this one")
          }
          handled.push(e.id)
        },
      })
      const next = buildEnvelope(
        { type: "test.run.finished", schemaVersion: 1, payload: {} },
        { projectId, actor: envelope.actor },
      )
      await sql.begin((tx) => appendEvent(tx, next))
      await drain()
      await until(() => handled.length === 1)
      await until(async () => {
        const rows = await sql`SELECT deliveries, error FROM dead_event WHERE consumer = ${name}`
        return rows.length === 1
      })
      const dead =
        await sql`SELECT event_id, deliveries, error FROM dead_event WHERE consumer = ${name}`
      expect(dead[0]).toMatchObject({
        event_id: envelope.id,
        deliveries: 3,
        error: "cannot handle this one",
      })
      expect(poisonAttempts).toBe(3)
      expect(handled).toEqual([next.id])

      // Once the cause is fixed, the set-aside event can be retried.
      healed = true
      expect(await retryDeadEvents(sql, name)).toBe(1)
      await sql`UPDATE outbox SET published_at = now() WHERE published_at IS NULL`
      const { pack } = await import("msgpackr")
      await broker.js.publish(
        `${broker.subjectPrefix}.v1.${projectId}.test.run.finished`,
        pack(envelope),
      )
      await until(() => handled.length === 2)
      expect(handled).toEqual([next.id, envelope.id])
    })

    test("a consumer that restarts resumes without reprocessing", async () => {
      const { projectId, envelope } = await seed()
      const name = `resume-${run}`
      const seen: string[] = []
      const handler = async (e: Envelope) => void seen.push(e.id)
      const filter = `${projectId}.test.>`
      {
        await using _c = await startConsumer(sql, broker, { name, filter, handler })
        await drain()
        await until(() => seen.length === 1)
      }
      const second = buildEnvelope(
        { type: "test.run.finished", schemaVersion: 1, payload: {} },
        { projectId, actor: envelope.actor },
      )
      await sql.begin((tx) => appendEvent(tx, second))
      await drain()
      await using _c2 = await startConsumer(sql, broker, { name, filter, handler })
      await until(() => seen.length === 2)
      expect(seen).toEqual([envelope.id, second.id])
    })
  })
})
