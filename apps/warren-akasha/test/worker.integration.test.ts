/**
 * The Akasha worker against a real Warren control plane and PostgreSQL, from an experiment to a
 * change that a person approved. Skipped unless WARREN_TEST_DATABASE_URL is set.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SQL } from "bun"
import { Worker } from "bunny-warren/worker"
import { generateToken, hashToken } from "../../warren/src/auth.ts"
import { ensureBootstrapAdmin } from "../../warren/src/bootstrap.ts"
import { startServer, type WarrenServer } from "../../warren/src/http/server.ts"
import { resetDatabase, until } from "../../warren/test/helpers.ts"
import { akashaHandlers } from "../src/handlers.ts"
import { labelsOf, loadPolicy } from "../src/policy.ts"
import { KINDS } from "../src/requests.ts"
import { WarrenTasks } from "../src/warren.ts"

setDefaultTimeout(60_000)

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
const SOURCE = `// Names of adults.
export function adultNames(users: { name: string; age: number }[]): string[] {
  return users.filter((user) => user.age >= 18).map((user) => user.name)
}
`

describe.skipIf(DB_URL === undefined)("akasha worker", () => {
  let sql: SQL
  let server: WarrenServer
  let base: string
  let worker: Worker
  let root: string
  let projectId: string
  let owner: string
  let agent: string
  const admin = generateToken()
  const realLog = console.log

  async function call(method: string, path: string, token: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: response.status, json: (await response.json()) as any }
  }
  const actor = async (kind: string) => {
    const name = `${kind}-${Bun.randomUUIDv7().slice(-12)}`
    const { json } = await call("POST", "/v1/actors", admin, { kind, name })
    return { id: json.actor.id as string, token: json.token as string }
  }
  const tasks = () => `/v1/projects/${projectId}/tasks`
  const get = async (id: string) => (await call("GET", `${tasks()}/${id}`, owner)).json.task
  const create = async (kind: string, input: Record<string, unknown>, token = owner) => {
    const requiredLabels = ["akasha:demo"]
    const made = await call("POST", tasks(), token, {
      kind,
      requiredLabels,
      input: { root: "demo", ...input },
    })
    expect(made.status).toBe(201)
    return made.json.task.id as string
  }
  const ended = async (id: string) => {
    const over = ["succeeded", "failed", "cancelled", "rejected"]
    await until(async () => over.includes((await get(id)).state), 50_000)
    return get(id)
  }
  const source = () => readFile(join(root, "users.ts"), "utf8")
  /** An experiment and a proposal for it, up to the task that waits for a person. */
  const proposed = async (): Promise<string> => {
    const quick = { file: "users.ts", cases: 40, benchmark: false }
    const experiment = await ended(await create(KINDS.experiment, quick))
    expect(experiment.state).toBe("succeeded")
    const { experimentId, candidates } = experiment.result
    const candidateId = candidates.find((c: any) => c.verdict === "no-counterexample").id
    const proposal = await ended(await create(KINDS.propose, { experimentId, candidateId }))
    expect(proposal.state).toBe("succeeded")
    expect(proposal.result.diff).toContain("-  return users.filter")
    return proposal.result.applyTaskId
  }

  beforeAll(async () => {
    console.log = () => {}
    root = await mkdtemp(join(tmpdir(), "warren-akasha-"))
    await writeFile(join(root, "users.ts"), SOURCE)
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    server = startServer({
      sql,
      host: "127.0.0.1",
      port: 0,
      executionProposeKinds: [KINDS.apply],
    })
    base = `http://127.0.0.1:${server.port}`
    const human = await actor("human")
    owner = human.token
    const asking = await actor("agent")
    agent = asking.token
    const working = await actor("worker")
    const slug = `ak-${Bun.randomUUIDv7().slice(-12)}`
    const project = await call("POST", "/v1/projects", owner, { slug, name: "A" })
    projectId = project.json.project.id
    for (const { id } of [asking, working]) {
      const path = `/v1/projects/${projectId}/members/${id}`
      await call("PUT", path, owner, { role: "member" })
    }
    const url = `${base.replace("http", "ws")}/v1/worker/connect`
    const policy = loadPolicy({ roots: { demo: { path: root, apply: {} } } })
    worker = new Worker({
      url,
      token: working.token,
      labels: labelsOf(policy),
      handlers: akashaHandlers(policy, new WarrenTasks(url)),
    })
    await worker.start()
  })
  afterAll(async () => {
    console.log = realLog
    await worker?.[Symbol.asyncDispose]()
    await server?.[Symbol.asyncDispose]()
    await sql?.close()
    if (root !== undefined) await rm(root, { recursive: true, force: true, maxRetries: 10 })
  })

  test("what an agent asks for waits, and then answers with a summary", async () => {
    const id = await create(KINDS.analyze, {}, agent)
    expect((await get(id)).state).toBe("proposed")
    await call("POST", `${tasks()}/${id}/approve`, owner)
    const task = await ended(id)
    expect(task.result).toMatchObject({ opportunityCount: 1, functions: 1 })
  })

  test("a refusal fails once, for good", async () => {
    const task = await ended(await create(KINDS.experiment, { file: "../outside.ts" }))
    expect(task).toMatchObject({ state: "failed", attempt: 1 })
    expect(task.error).toContain("outside")
  })

  test("a rejected change leaves the file as it was", async () => {
    const id = await proposed()
    const waiting = await get(id)
    expect(waiting).toMatchObject({ state: "proposed", kind: KINDS.apply })
    expect(waiting.input.diff).toContain("+  for (const item of users)")
    expect((await call("POST", `${tasks()}/${id}/approve`, agent)).status).toBe(403)
    expect((await call("POST", `${tasks()}/${id}/reject`, owner, { note: "no" })).status).toBe(200)
    expect((await ended(id)).state).toBe("rejected")
    expect(await source()).toBe(SOURCE)
  })

  test("a task made by hand does not replace a person's decision", async () => {
    const { input } = await get(await proposed())
    const { root: _root, ...rest } = input
    const task = await ended(await create(KINDS.apply, rest))
    expect(task.state).toBe("failed")
    expect(task.error).toContain("nobody approved this change")
    expect(await source()).toBe(SOURCE)
  })

  test("an approved change is written, and only that one", async () => {
    const id = await proposed()
    expect(await source()).toBe(SOURCE)
    expect((await call("POST", `${tasks()}/${id}/approve`, owner)).status).toBe(200)
    const task = await ended(id)
    expect(task).toMatchObject({
      state: "succeeded",
      result: { state: "applied", changed: true, file: "users.ts" },
    })
    const now = await source()
    expect(now).toContain("for (const item of users)")
    expect(now).toStartWith("// Names of adults.\n")
  })
})
