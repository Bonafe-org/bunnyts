/**
 * The sandbox worker against a real Warren control plane, PostgreSQL and container
 * engine. Skipped unless WARREN_TEST_DATABASE_URL is set and WARREN_TEST_DOCKER=1.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { SQL } from "bun"
import { Worker } from "bunny-warren/worker"
import { generateToken, hashToken } from "../../warren/src/auth.ts"
import { ensureBootstrapAdmin } from "../../warren/src/bootstrap.ts"
import { startServer, type WarrenServer } from "../../warren/src/http/server.ts"
import { resetDatabase, until } from "../../warren/test/helpers.ts"
import { containerName, type Engine, sweep } from "../src/docker.ts"
import { sandboxHandler, sandboxLabels } from "../src/handler.ts"
import { loadPolicy, SANDBOX_KIND } from "../src/policy.ts"
import { TEST_IMAGE } from "./image.ts"

setDefaultTimeout(120_000)

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
const ON = DB_URL !== undefined && process.env["WARREN_TEST_DOCKER"] === "1"

describe.skipIf(!ON)("sandbox worker", () => {
  let sql: SQL
  let server: WarrenServer
  let base: string
  let worker: Worker
  let projectId: string
  let owner: { id: string; token: string }
  let agent: { id: string; token: string }
  const admin = generateToken()
  const realLog = console.log
  const engine: Engine = { bin: "docker", owner: `itest-${process.pid}` }
  const policy = loadPolicy({
    profiles: {
      shell: {
        image: TEST_IMAGE,
        limits: { timeoutMs: 20_000, memoryMb: 64, cpus: 1, pids: 32, outputBytes: 2000 },
      },
      echo: {
        image: TEST_IMAGE,
        programs: ["echo"],
        limits: { timeoutMs: 20_000, memoryMb: 64, cpus: 1, pids: 32, outputBytes: 2000 },
      },
    },
  })

  async function call(method: string, path: string, token: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: (await res.json()) as any }
  }
  const mk = async (kind: string) => {
    const r = await call("POST", "/v1/actors", admin, {
      kind,
      name: `${kind}-${Bun.randomUUIDv7().slice(-12)}`,
    })
    return { id: r.json.actor.id as string, token: r.json.token as string }
  }
  const tasks = () => `/v1/projects/${projectId}/tasks`
  const get = async (id: string) => (await call("GET", `${tasks()}/${id}`, owner.token)).json.task
  const create = (
    input: Record<string, unknown>,
    token = owner.token,
    extra: Record<string, unknown> = {},
  ) =>
    call("POST", tasks(), token, {
      kind: SANDBOX_KIND,
      requiredLabels: [`sandbox:${String(input["profile"])}`],
      input,
      ...extra,
    })
  const done = async (id: string) => {
    await until(
      async () => ["succeeded", "failed", "cancelled"].includes((await get(id)).state),
      60_000,
    )
    return get(id)
  }
  const events = async (taskId: string) =>
    (await sql`
      SELECT type, envelope FROM event_log
      WHERE project_id = ${projectId} AND envelope::text LIKE ${`%${taskId}%`} ORDER BY seq`) as any[]

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    server = startServer({ sql, host: "127.0.0.1", port: 0 })
    base = `http://127.0.0.1:${server.port}`
    owner = await mk("human")
    agent = await mk("agent")
    const w = await mk("worker")
    const p = await call("POST", "/v1/projects", owner.token, {
      slug: `sbx-${Bun.randomUUIDv7().slice(-12)}`,
      name: "S",
    })
    projectId = p.json.project.id
    for (const a of [w, agent]) {
      await call("PUT", `/v1/projects/${projectId}/members/${a.id}`, owner.token, {
        role: "member",
      })
    }
    worker = new Worker({
      url: `${base.replace("http", "ws")}/v1/worker/connect`,
      token: w.token,
      labels: sandboxLabels(policy),
      slots: 2,
      handlers: { [SANDBOX_KIND]: sandboxHandler(engine, policy) },
    })
    await worker.start()
  })
  afterAll(async () => {
    console.log = realLog
    await worker?.[Symbol.asyncDispose]()
    await server?.[Symbol.asyncDispose]()
    await sweep(engine)
    await sql?.close()
  })

  test("a task runs in a container and its result says how it ended and under which rules", async () => {
    const t = await create({ profile: "shell", command: ["sh", "-c", "echo hello; exit 2"] })
    expect(t.status).toBe(201)
    const task = await done(t.json.task.id)
    expect(task.state).toBe("succeeded")
    expect(task.result).toMatchObject({
      outcome: "exited",
      exitCode: 2,
      stdout: "hello\n",
      profile: "shell",
      isolation: "container",
      image: TEST_IMAGE,
      limits: { memoryMb: 64 },
    })
  })

  test("the rules an execution got are recorded on the task before it runs", async () => {
    const t = await create({ profile: "shell", command: ["true"], limits: { memoryMb: 32 } })
    await done(t.json.task.id)
    const text = JSON.stringify(await events(t.json.task.id))
    expect(text).toContain(
      "sandbox allowed: profile shell, isolation container, program true, workspace none, network none",
    )
    expect(text).toContain("32 MB")
  })

  test("a request the policy refuses fails once, for good, and starts no container", async () => {
    const t = await create({ profile: "echo", command: ["sh", "-c", "id"] })
    const task = await done(t.json.task.id)
    expect(task.state).toBe("failed")
    expect(task.attempt).toBe(1)
    expect(JSON.stringify(task)).toContain("does not allow the program sh")
  })

  test("a task for a profile no worker has is not picked up", async () => {
    const t = await create({ profile: "nope", command: ["true"] })
    await Bun.sleep(1500)
    expect((await get(t.json.task.id)).state).toBe("queued")
    await call("POST", `${tasks()}/${t.json.task.id}/cancel`, owner.token)
  })

  test("cancelling the task kills its container", async () => {
    const t = await create({ profile: "shell", command: ["sleep", "120"] })
    const id: string = t.json.task.id
    const running = async () => {
      const p = Bun.spawn(
        ["docker", "ps", "--format", "{{.Names}}", "--filter", `name=${containerName(id)}`],
        { stdout: "pipe" },
      )
      return (await new Response(p.stdout).text()).trim() !== ""
    }
    await until(running, 30_000)
    expect((await call("POST", `${tasks()}/${id}/cancel`, owner.token)).status).toBe(200)
    const task = await done(id)
    expect(task.state).toBe("cancelled")
    await until(async () => !(await running()), 30_000)
  })

  test("creating the same task twice runs it once", async () => {
    const id = Bun.randomUUIDv7()
    const input = { profile: "shell", command: ["sh", "-c", "echo once"] }
    const a = await create(input, owner.token, { id })
    const b = await create(input, owner.token, { id })
    expect([a.status, b.status].sort()).toEqual([200, 201])
    const task = await done(id)
    expect(task.attempt).toBe(1)
    const started = (await events(id)).filter((e) => e.type === "warren.task.started")
    expect(started.length).toBe(1)
  })

  test("what an agent asks to run waits for a person", async () => {
    const t = await create(
      { profile: "shell", command: ["sh", "-c", "echo from-agent"] },
      agent.token,
    )
    const id: string = t.json.task.id
    expect(t.json.task.state).toBe("proposed")
    await Bun.sleep(1500)
    expect((await get(id)).state).toBe("proposed")
    expect((await call("POST", `${tasks()}/${id}/approve`, agent.token)).status).toBe(403)
    expect((await call("POST", `${tasks()}/${id}/approve`, owner.token)).status).toBe(200)
    expect((await done(id)).result.stdout).toBe("from-agent\n")
  })

  test("the execution's credential and the worker's token are not inside the container", async () => {
    const t = await create({
      profile: "shell",
      command: ["sh", "-c", "env; cat /proc/1/environ | tr '\\0' '\\n'"],
    })
    const task = await done(t.json.task.id)
    expect(task.result.stdout).not.toMatch(/wrn_|WARREN|authorization/i)
  })
})
