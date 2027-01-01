// GitHub identity (ADR 0027): who must link an account, how one is proven, and that the
// GitHub token is used once and kept nowhere. GitHub itself is a stand-in on this machine.
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { createGithubVerifier } from "../src/github.ts"
import { startServer, type WarrenServer } from "../src/http/server.ts"
import { resetDatabase, SAMPLE_SECRETS } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
if (DB_URL === undefined) {
  console.warn("github identity integration tests skipped: set WARREN_TEST_DATABASE_URL")
}

interface Who {
  readonly actor: { readonly id: string }
  readonly token: string
}

/** Tokens the stand-in knows, built at run time so no file holds a credential shape. */
const ghToken = (n: number) => `${SAMPLE_SECRETS.github.slice(0, -2)}${String(n).padStart(2, "0")}`
const OCTO = ghToken(1)
const HUBOT = ghToken(2)
const REDIRECTED = ghToken(3)
const BROKEN = ghToken(4)
const UNKNOWN = ghToken(9)

describe.skipIf(DB_URL === undefined)("github identity", () => {
  const admin = generateToken()
  let sql: SQL
  let server: WarrenServer
  let open: WarrenServer
  let base: string
  let github: ReturnType<typeof Bun.serve>
  let elsewhere: ReturnType<typeof Bun.serve>
  /** Authorization headers that reached the host a redirect pointed at. */
  const leaked: string[] = []
  const logged: string[] = []
  const realLog = console.log

  async function call(method: string, path: string, token: string, body?: unknown, at = base) {
    const res = await fetch(`${at}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: (await res.json()) as any }
  }
  const actor = async (kind: string, name: string): Promise<Who> =>
    (await call("POST", "/v1/actors", admin, { kind, name })).json
  const link = (who: Who, token: string, id = who.actor.id, at = base) =>
    call("POST", `/v1/actors/${id}/github`, who.token, { token }, at)

  beforeAll(async () => {
    console.log = (line: unknown) => void logged.push(String(line))
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    elsewhere = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(req) {
        leaked.push(req.headers.get("authorization") ?? "")
        return Response.json({ login: "attacker", id: 666 })
      },
    })
    github = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(req) {
        if (new URL(req.url).pathname !== "/user") return new Response("no", { status: 404 })
        const token = req.headers.get("authorization")?.replace("Bearer ", "")
        if (token === OCTO) return Response.json({ login: "octocat", id: 583231, name: "x" })
        if (token === HUBOT) return Response.json({ login: "hubot", id: 480938 })
        if (token === REDIRECTED) {
          return Response.redirect(`http://127.0.0.1:${elsewhere.port}/user`, 302)
        }
        if (token === BROKEN) return Response.json({ login: "<script>", id: "1" })
        return Response.json({ message: "Bad credentials" }, { status: 401 })
      },
    })
    const verify = createGithubVerifier(`http://127.0.0.1:${github.port}`)
    server = startServer({
      sql,
      host: "127.0.0.1",
      port: 0,
      github: { verify, required: true },
      throttle: { maxFailures: 3, windowMs: 60_000, blockMs: 60_000 },
    })
    base = `http://127.0.0.1:${server.port}`
    // The same database behind a node that does not ask for GitHub at all.
    open = startServer({ sql, host: "127.0.0.1", port: 0 })
  })

  afterAll(async () => {
    await server[Symbol.asyncDispose]()
    await open[Symbol.asyncDispose]()
    await github.stop(true)
    await elsewhere.stop(true)
    await sql.close()
    console.log = realLog
  })

  test("a person or an agent can do nothing before linking; machines are not asked", async () => {
    const person = await actor("human", "gh-person")
    const agent = await actor("agent", "gh-agent")
    const service = await actor("service", "gh-service")
    const worker = await actor("worker", "gh-worker")

    for (const who of [person, agent]) {
      const refused = await call("POST", "/v1/projects", who.token, { slug: "nope", name: "No" })
      expect(refused.status).toBe(403)
      expect(refused.json.error.code).toBe("github_identity_required")
      expect((await call("GET", "/v1/governor/providers", who.token)).status).toBe(403)
    }
    for (const who of [service, worker]) {
      expect((await call("GET", "/v1/governor/providers", who.token)).status).toBe(200)
    }
    // The administrator made at start is a service: it can still create actors.
    expect((await call("GET", "/v1/audit", admin)).status).toBe(200)

    // Asking who it is stays possible: that is how a client learns the id to link.
    const me = await call("GET", "/v1/me", person.token)
    expect(me.json.actor).toEqual({
      id: person.actor.id,
      kind: "human",
      name: "gh-person",
      isAdmin: false,
      github: null,
    })

    const linked = await link(person, OCTO)
    expect(linked.status).toBe(200)
    expect((await call("GET", "/v1/me", person.token)).json.actor.github.login).toBe("octocat")
    expect(linked.json.github).toEqual({ login: "octocat", id: 583231 })
    const created = await call("POST", "/v1/projects", person.token, { slug: "gh", name: "GH" })
    expect(created.status).toBe(201)

    // Still refused for the agent: one actor's link says nothing about another.
    expect((await call("GET", "/v1/governor/providers", agent.token)).status).toBe(403)
  })

  test("an account is linked only by its holder, for itself", async () => {
    const a = await actor("human", "gh-a")
    const b = await actor("human", "gh-b")
    // Not for someone else, even with a good GitHub token, and not by the administrator.
    expect((await link(a, OCTO, b.actor.id)).status).toBe(403)
    expect((await link({ actor: b.actor, token: admin }, OCTO)).status).toBe(403)
    const rows = (await sql`
      SELECT github_login FROM actor WHERE id = ${b.actor.id}`) as { github_login: unknown }[]
    expect(rows[0]!.github_login).toBeNull()

    // Two actors may share an account: a person and the agents working for them.
    expect((await link(a, HUBOT)).status).toBe(200)
    expect((await link(b, HUBOT)).status).toBe(200)
    // Linking again replaces the account.
    expect((await link(b, OCTO)).json.github.login).toBe("octocat")
  })

  test("the GitHub token is used once and kept nowhere", async () => {
    const who = await actor("human", "gh-quiet")
    expect((await link(who, OCTO)).status).toBe(200)
    const dump = JSON.stringify([
      await sql`SELECT * FROM actor`,
      await sql`SELECT * FROM identity_audit`,
      await sql`SELECT * FROM event_log`,
      await sql`SELECT * FROM actor_token`,
    ])
    expect(dump).not.toContain(OCTO)
    expect(logged.join("\n")).not.toContain(OCTO)
    // What is kept: who linked which account.
    const trail = (await call("GET", `/v1/audit?actor=${who.actor.id}`, admin)).json.records
    expect(trail.at(-1)).toMatchObject({
      action: "github.linked",
      by: who.actor.id,
      detail: { login: "octocat", id: 583231 },
    })
    // Everywhere else a GitHub token in a body is still refused as a leaked credential.
    const leak = await call("POST", "/v1/projects", who.token, { slug: "leak", name: OCTO })
    expect(leak.status).toBe(422)
    expect(leak.json.error.code).toBe("secret_detected")
  })

  test("the token does not follow a redirect, and a strange answer is not believed", async () => {
    const who = await actor("human", "gh-redirect")
    const redirected = await link(who, REDIRECTED)
    expect(redirected.status).toBe(502)
    expect(leaked).toEqual([])
    const broken = await link(who, BROKEN)
    expect(broken.status).toBe(502)
    expect(JSON.stringify(broken.json)).not.toContain("script")
    for (const bad of ["short", `${OCTO} `, `${OCTO}\n`, "a".repeat(401)]) {
      expect((await link(who, bad)).status).toBe(422)
    }
    const rows = (await sql`
      SELECT github_login FROM actor WHERE id = ${who.actor.id}`) as { github_login: unknown }[]
    expect(rows[0]!.github_login).toBeNull()
  })

  test("a node without GitHub identity links nothing and asks for nothing", async () => {
    const who = await actor("human", "gh-open")
    const at = `http://127.0.0.1:${open.port}`
    expect((await call("GET", "/v1/governor/providers", who.token, undefined, at)).status).toBe(200)
    expect((await link(who, OCTO, who.actor.id, at)).status).toBe(404)
  })

  test("members show their account; a task shows its session; a project its repository", async () => {
    const owner = await actor("human", "gh-owner")
    const helper = await actor("agent", "gh-helper")
    const machine = await actor("worker", "gh-machine")
    await link(owner, OCTO)
    await link(helper, OCTO)
    const projectId = (
      await call("POST", "/v1/projects", owner.token, { slug: "gh-show", name: "Show" })
    ).json.project.id
    for (const who of [helper, machine]) {
      await call("PUT", `/v1/projects/${projectId}/members/${who.actor.id}`, owner.token, {
        role: "member",
      })
    }
    const members = (await call("GET", `/v1/projects/${projectId}/members`, owner.token)).json
      .members
    expect(members.map((m: any) => [m.name, m.github])).toEqual([
      ["gh-helper", { login: "octocat", id: 583231 }],
      ["gh-machine", null],
      ["gh-owner", { login: "octocat", id: 583231 }],
    ])

    const session = { tool: "claude-code", id: "sess-01HZX", label: "Fix the flaky test" }
    const made = await call("POST", `/v1/projects/${projectId}/tasks`, helper.token, {
      kind: "build",
      session,
    })
    expect(made.status).toBe(201)
    expect(made.json.task.session).toEqual(session)
    const plain = await call("POST", `/v1/projects/${projectId}/tasks`, owner.token, {
      kind: "build",
    })
    expect(plain.json.task.session).toBeNull()
    const events = (await call("GET", `/v1/projects/${projectId}/events`, owner.token)).json.events
    const created = events.filter((e: any) => e.envelope.type === "warren.task.created")
    expect(created[0].envelope.payload.session).toEqual(session)
    expect("session" in created[1].envelope.payload).toBe(false)
    for (const bad of [
      { tool: "x", id: "a\u0007b" },
      { tool: "", id: "a" },
      { tool: "x", id: "a", extra: 1 },
      { tool: "x", id: "a".repeat(129) },
      { tool: "x", id: "a", label: "line\nbreak" },
    ]) {
      const r = await call("POST", `/v1/projects/${projectId}/tasks`, helper.token, {
        kind: "build",
        session: bad,
      })
      expect(r.status).toBe(422)
    }

    const repo = (who: Who, repository: unknown) =>
      call("PUT", `/v1/projects/${projectId}/repository`, who.token, { repository })
    expect((await repo(helper, "octo/app")).status).toBe(403)
    for (const bad of [
      "octo",
      "https://github.com/octo/app",
      "octo/app/x",
      "../x",
      "octo/..",
      "",
    ]) {
      expect((await repo(owner, bad)).status).toBe(422)
    }
    const set = await repo(owner, "octo/app")
    expect(set.status).toBe(200)
    expect(set.json.project.repository).toBe("octo/app")
    expect(
      (await call("GET", `/v1/projects/${projectId}`, helper.token)).json.project.repository,
    ).toBe("octo/app")
    expect((await repo(owner, null)).json.project.repository).toBeNull()
    const after = (await call("GET", `/v1/projects/${projectId}/events`, owner.token)).json.events
    expect(
      after
        .filter((e: any) => e.envelope.type === "warren.project.repository_set")
        .map((e: any) => e.envelope.payload),
    ).toEqual([
      { repository: "octo/app", previous: null },
      { repository: null, previous: "octo/app" },
    ])
  })

  // Last: it leaves this address refused for a while.
  test("tokens GitHub refuses count as failed guesses", async () => {
    const who = await actor("human", "gh-guess")
    for (let i = 0; i < 3; i++) {
      const refused = await link(who, UNKNOWN)
      expect(refused.status).toBe(422)
      expect(refused.json.error.code).toBe("github_rejected")
    }
    const blocked = await link(who, OCTO)
    expect(blocked.status).toBe(429)
    const rows = (await sql`
      SELECT github_login FROM actor WHERE id = ${who.actor.id}`) as { github_login: unknown }[]
    expect(rows[0]!.github_login).toBeNull()
  })
})
