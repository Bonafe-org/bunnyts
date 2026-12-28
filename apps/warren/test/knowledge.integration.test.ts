/** Knowledge and experiments against a real PostgreSQL. Skipped without WARREN_TEST_DATABASE_URL. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { createApp } from "../src/http/app.ts"
import { resetDatabase } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]

describe.skipIf(DB_URL === undefined)("knowledge and experiments", () => {
  let sql: SQL
  let app: (req: Request) => Promise<Response>
  const admin = generateToken()
  const realLog = console.log

  async function call(method: string, path: string, token: string, body?: unknown) {
    const res = await app(
      new Request(`http://w${path}`, {
        method,
        headers: { authorization: `Bearer ${token}` },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    )
    return { status: res.status, json: (await res.json()) as any }
  }

  async function actor(kind: string) {
    const r = await call("POST", "/v1/actors", admin, {
      kind,
      name: `${kind}-${Bun.randomUUIDv7().slice(-12)}`,
    })
    return { id: r.json.actor.id as string, token: r.json.token as string }
  }

  /** A project with a human owner, a second human, and an agent. */
  async function project() {
    const owner = await actor("human")
    const reviewer = await actor("human")
    const agent = await actor("agent")
    const p = await call("POST", "/v1/projects", owner.token, {
      slug: `k-${Bun.randomUUIDv7().slice(-12)}`,
      name: "K",
    })
    const id: string = p.json.project.id
    for (const a of [reviewer, agent]) {
      await call("PUT", `/v1/projects/${id}/members/${a.id}`, owner.token, { role: "member" })
    }
    const path = `/v1/projects/${id}`
    const note = { type: "note", ref: "seen in the build log" }
    return {
      id,
      path,
      owner,
      reviewer,
      agent,
      note,
      record: (body: Record<string, unknown> = {}, token = agent.token) =>
        call("POST", `${path}/knowledge`, token, {
          id: Bun.randomUUIDv7(),
          statement: "Builds fail when the cache is cold",
          evidence: [note],
          ...body,
        }),
      act: (kid: string, action: string, token: string, body?: unknown) =>
        call("POST", `${path}/knowledge/${kid}/${action}`, token, body),
      plan: (eid: string, body: Record<string, unknown> = {}, token = agent.token) =>
        call("PUT", `${path}/experiments/${eid}`, token, {
          title: "Cold cache",
          hypothesis: "A cold cache doubles build time",
          baseline: "warm cache build",
          variables: "cache state",
          environment: "CI runner, 8 cores",
          metrics: "wall time",
          expected: "about 2x",
          plannedRepetitions: 5,
          ...body,
        }),
      xact: (eid: string, action: string, token: string, body?: unknown) =>
        call("POST", `${path}/experiments/${eid}/${action}`, token, body),
      types: async () =>
        ((await call("GET", `${path}/events?limit=500`, owner.token)).json.events as any[]).map(
          (e) => e.envelope.type,
        ),
    }
  }
  const RESULT = {
    repetitions: 5,
    result: "warm 61 s, cold 118 s (median of 5)",
    interpretation: "close to 2x",
    reproduce: "ci/run-build.sh --cache=cold",
    hypothesisHeld: true,
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    app = createApp({ sql })
  })

  afterAll(async () => {
    await sql?.close()
    console.log = realLog
  })

  describe("knowledge", () => {
    test("an agent's claim goes observed, proposed, then verified by a person", async () => {
      const p = await project()
      const r = await p.record()
      expect(r.status).toBe(201)
      expect(r.json.knowledge).toMatchObject({ status: "observed", authorId: p.agent.id })
      const kid = r.json.knowledge.id
      expect((await p.act(kid, "propose", p.agent.token)).json.knowledge.status).toBe("proposed")
      const v = await p.act(kid, "verify", p.reviewer.token, { note: "reproduced on my machine" })
      expect(v.json.knowledge).toMatchObject({
        status: "verified",
        decidedBy: p.reviewer.id,
        decisionNote: "reproduced on my machine",
      })
      expect((await p.types()).filter((t) => t.startsWith("warren.knowledge."))).toEqual([
        "warren.knowledge.observed",
        "warren.knowledge.proposed",
        "warren.knowledge.verified",
      ])
    })

    test("recording the same id twice keeps one record and one event", async () => {
      const p = await project()
      const id = Bun.randomUUIDv7()
      const first = await p.record({ id })
      const second = await p.record({ id, statement: "something else" })
      expect([first.status, second.status]).toEqual([201, 200])
      expect(second.json.knowledge.statement).toBe("Builds fail when the cache is cold")
      expect((await p.types()).filter((t) => t === "warren.knowledge.observed")).toHaveLength(1)
    })

    test("an agent cannot verify, not even someone else's claim", async () => {
      const p = await project()
      const other = await actor("agent")
      await call("PUT", `${p.path}/members/${other.id}`, p.owner.token, { role: "member" })
      const kid = (await p.record()).json.knowledge.id
      await p.act(kid, "propose", p.agent.token)
      expect((await p.act(kid, "verify", p.agent.token, { note: "trust me" })).status).toBe(403)
      expect((await p.act(kid, "verify", other.token, { note: "looks right" })).status).toBe(403)
      expect((await p.act(kid, "reject", other.token, { note: "no" })).status).toBe(403)
    })

    test("a person cannot verify their own claim", async () => {
      const p = await project()
      const kid = (await p.record({}, p.owner.token)).json.knowledge.id
      await p.act(kid, "propose", p.owner.token)
      expect((await p.act(kid, "verify", p.owner.token, { note: "mine" })).status).toBe(403)
      expect((await p.act(kid, "verify", p.reviewer.token, { note: "checked" })).status).toBe(200)
    })

    test("nothing is proposed without evidence or verified without being proposed", async () => {
      const p = await project()
      const kid = (await p.record({ evidence: [] })).json.knowledge.id
      expect((await p.act(kid, "propose", p.agent.token)).status).toBe(422)
      expect((await p.act(kid, "verify", p.reviewer.token, { note: "x" })).status).toBe(409)
      await p.act(kid, "evidence", p.agent.token, { evidence: [p.note] })
      expect((await p.act(kid, "propose", p.agent.token)).status).toBe(200)
      expect((await p.act(kid, "verify", p.reviewer.token, {})).status).toBe(422) // a note is required
    })

    test("evidence must exist in the same project", async () => {
      const p = await project()
      const q = await project()
      const task = (await call("POST", `${q.path}/tasks`, q.owner.token, { kind: "x" })).json.task
        .id
      expect((await p.record({ evidence: [{ type: "task", ref: task }] })).status).toBe(422)
      expect((await q.record({ evidence: [{ type: "task", ref: task }] })).status).toBe(201)
      expect(
        (await p.record({ evidence: [{ type: "event", ref: Bun.randomUUIDv7() }] })).status,
      ).toBe(422)
      expect((await p.record({ evidence: [{ type: "url", ref: "not a url" }] })).status).toBe(422)
      const events = (await call("GET", `${p.path}/events?limit=10`, p.owner.token)).json.events
      const eventId = events[0].envelope.id
      expect((await p.record({ evidence: [{ type: "event", ref: eventId }] })).status).toBe(201)
      expect((await q.record({ evidence: [{ type: "event", ref: eventId }] })).status).toBe(422)
    })

    test("a claim resting on an experiment cannot be verified before the experiment has a result", async () => {
      const p = await project()
      const eid = Bun.randomUUIDv7()
      await p.plan(eid)
      const kid = (await p.record({ evidence: [{ type: "experiment", ref: eid }] })).json.knowledge
        .id
      await p.act(kid, "propose", p.agent.token)
      const early = await p.act(kid, "verify", p.reviewer.token, { note: "ok" })
      expect([early.status, early.json.error.code]).toEqual([422, "experiment_not_completed"])
      await p.xact(eid, "start", p.agent.token)
      await p.xact(eid, "complete", p.agent.token, RESULT)
      expect((await p.act(kid, "verify", p.reviewer.token, { note: "ok" })).status).toBe(200)
    })

    test("a rejected or verified record is closed", async () => {
      const p = await project()
      const kid = (await p.record()).json.knowledge.id
      await p.act(kid, "propose", p.agent.token)
      expect(
        (await p.act(kid, "reject", p.reviewer.token, { note: "could not reproduce" })).json
          .knowledge.status,
      ).toBe("rejected")
      expect((await p.act(kid, "evidence", p.agent.token, { evidence: [p.note] })).status).toBe(409)
      expect((await p.act(kid, "propose", p.agent.token)).status).toBe(409)
      expect(
        (await p.act(kid, "verify", p.reviewer.token, { note: "changed my mind" })).status,
      ).toBe(409)
      expect((await p.act(kid, "reject", p.reviewer.token, { note: "again" })).status).toBe(200) // repeat is a no-op
    })

    test("a newer verified record supersedes the old one; an unverified one does not", async () => {
      const p = await project()
      const old = (await p.record()).json.knowledge.id
      expect((await p.record({ supersedes: old })).status).toBe(422) // old is not verified yet
      await p.act(old, "propose", p.agent.token)
      await p.act(old, "verify", p.reviewer.token, { note: "ok" })
      const next = (await p.record({ statement: "Only on Windows runners", supersedes: old })).json
        .knowledge.id
      await p.act(next, "propose", p.agent.token)
      expect(
        (await call("GET", `${p.path}/knowledge/${old}`, p.owner.token)).json.knowledge.status,
      ).toBe("verified")
      await p.act(next, "verify", p.reviewer.token, { note: "narrower and correct" })
      const after = (await call("GET", `${p.path}/knowledge/${old}`, p.owner.token)).json.knowledge
      expect(after).toMatchObject({ status: "superseded", supersededBy: next })
      expect(await p.types()).toContain("warren.knowledge.superseded")
    })

    test("lists by status and tag; readers read but do not write; outsiders see nothing", async () => {
      const p = await project()
      const reader = await actor("human")
      const outsider = await actor("human")
      await call("PUT", `${p.path}/members/${reader.id}`, p.owner.token, { role: "reader" })
      await p.record({ tags: ["build", "cache"] })
      const kid = (await p.record({ tags: ["network"] })).json.knowledge.id
      await p.act(kid, "propose", p.agent.token)
      const list = async (q: string, token = reader.token) =>
        call("GET", `${p.path}/knowledge${q}`, token)
      expect((await list("")).json.knowledge).toHaveLength(2)
      expect((await list("?status=proposed")).json.knowledge.map((k: any) => k.id)).toEqual([kid])
      expect((await list("?tag=cache")).json.knowledge).toHaveLength(1)
      expect((await list("?status=nonsense")).status).toBe(422)
      expect((await p.record({}, reader.token)).status).toBe(403)
      expect((await p.act(kid, "verify", reader.token, { note: "x" })).status).toBe(403)
      expect((await list("", outsider.token)).status).toBe(403)
    })
  })

  describe("experiments", () => {
    test("plan, start, complete; the record carries result and reproduction steps", async () => {
      const p = await project()
      const eid = Bun.randomUUIDv7()
      expect((await p.plan(eid)).json.experiment.state).toBe("planned")
      expect((await p.xact(eid, "start", p.agent.token)).json.experiment.state).toBe("running")
      const done = await p.xact(eid, "complete", p.agent.token, RESULT)
      expect(done.json.experiment).toMatchObject({
        state: "completed",
        hypothesisHeld: true,
        repetitions: 5,
        reproduce: "ci/run-build.sh --cache=cold",
      })
      expect((await p.types()).filter((t) => t.startsWith("warren.experiment."))).toEqual([
        "warren.experiment.planned",
        "warren.experiment.started",
        "warren.experiment.completed",
      ])
    })

    test("the plan can be revised before the start and is fixed after it", async () => {
      const p = await project()
      const eid = Bun.randomUUIDv7()
      await p.plan(eid)
      expect((await p.plan(eid, { expected: "about 1.5x" })).json.experiment.expected).toBe(
        "about 1.5x",
      )
      await p.xact(eid, "start", p.agent.token)
      const moved = await p.plan(eid, { expected: "about 3x" })
      expect([moved.status, moved.json.error.code]).toEqual([409, "plan_fixed"])
      expect((await p.plan(eid, { expected: "about 1.5x" })).status).toBe(200) // identical: no-op
    })

    test("an experiment cannot be completed without result, interpretation and reproduction steps", async () => {
      const p = await project()
      const eid = Bun.randomUUIDv7()
      await p.plan(eid)
      expect((await p.xact(eid, "complete", p.agent.token, RESULT)).status).toBe(409) // not started
      await p.xact(eid, "start", p.agent.token)
      for (const missing of [
        "result",
        "interpretation",
        "reproduce",
        "repetitions",
        "hypothesisHeld",
      ]) {
        const { [missing]: _, ...partial } = RESULT as Record<string, unknown>
        expect((await p.xact(eid, "complete", p.agent.token, partial)).status).toBe(422)
      }
      expect(
        (await p.xact(eid, "complete", p.agent.token, { ...RESULT, repetitions: 0 })).status,
      ).toBe(422)
    })

    test("a negative result is recorded as such, and running fewer repetitions than planned is flagged", async () => {
      const p = await project()
      const eid = Bun.randomUUIDv7()
      await p.plan(eid)
      await p.xact(eid, "start", p.agent.token)
      const done = await p.xact(eid, "complete", p.agent.token, {
        ...RESULT,
        repetitions: 2,
        hypothesisHeld: false,
      })
      expect(done.json.experiment).toMatchObject({
        hypothesisHeld: false,
        repetitions: 2,
        plannedRepetitions: 5,
      })
      const events = (await call("GET", `${p.path}/events?limit=500`, p.owner.token)).json
        .events as any[]
      const completed = events.find((e) => e.envelope.type === "warren.experiment.completed")
      expect(completed.envelope.payload).toMatchObject({
        hypothesisHeld: false,
        fewerRepetitionsThanPlanned: true,
      })
    })

    test("completing or abandoning twice changes nothing; a completed one cannot be abandoned", async () => {
      const p = await project()
      const a = Bun.randomUUIDv7()
      await p.plan(a)
      await p.xact(a, "start", p.agent.token)
      await p.xact(a, "complete", p.agent.token, RESULT)
      const again = await p.xact(a, "complete", p.agent.token, { ...RESULT, result: "rewritten" })
      expect(again.json.experiment.result).toBe(RESULT.result)
      expect((await p.xact(a, "abandon", p.agent.token, { note: "oops" })).status).toBe(409)
      const b = Bun.randomUUIDv7()
      await p.plan(b)
      expect(
        (await p.xact(b, "abandon", p.agent.token, { note: "no hardware" })).json.experiment.state,
      ).toBe("abandoned")
      expect(
        (await p.xact(b, "abandon", p.agent.token, { note: "again" })).json.experiment.closingNote,
      ).toBe("no hardware")
      expect((await p.xact(b, "start", p.agent.token)).status).toBe(409)
      expect(
        (await call("GET", `${p.path}/experiments`, p.owner.token)).json.experiments,
      ).toHaveLength(2)
    })
  })
})
