/** What the worker refuses before Akasha or Warren is asked anything. */
import { afterAll, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Akasha } from "bunny-akasha"
import { PermanentFailure, Redacted, type TaskContext } from "bunny-warren/worker"
import { akashaHandlers } from "../src/handlers.ts"
import { labelsOf, loadPolicy } from "../src/policy.ts"
import { KINDS } from "../src/requests.ts"
import { uuidFor, WarrenTasks } from "../src/warren.ts"

const SOURCE =
  "export const f = (xs: number[]): number[] => xs.filter((x) => x > 1).map((x) => x * 2)\n"
const root = await mkdtemp(join(tmpdir(), "warren-akasha-"))
await writeFile(join(root, "a.ts"), SOURCE)
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 10 }))

/** Answers like Warren, with whatever `task` is at the time. */
let task: Record<string, unknown> = {}
let status = 200
const asked: { method: string; path: string; body: unknown }[] = []
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const body = request.method === "POST" ? await request.json() : undefined
    asked.push({ method: request.method, path: new URL(request.url).pathname, body })
    return Response.json({ task }, { status })
  },
})
afterAll(() => server.stop(true))

const handlers = (apply?: { test?: string[] }) =>
  akashaHandlers(
    loadPolicy({ roots: { demo: { path: root, ...(apply !== undefined && { apply }) } } }),
    new WarrenTasks(`ws://127.0.0.1:${server.port}/v1/worker/connect`),
  )
const context = (input: Record<string, unknown>): TaskContext => ({
  task: { id: "task-1", projectId: "project-1", kind: "", input, correlationId: "c" } as never,
  attempt: 1,
  signal: new AbortController().signal,
  credential: Redacted.make("token"),
  progress: () => {},
})
const run = (kind: string, input: Record<string, unknown>, apply?: { test?: string[] }) =>
  handlers(apply)[kind]!(context({ root: "demo", ...input }))

test("the policy refuses what it does not know, and a project that is not there", () => {
  expect(() => loadPolicy({ roots: {} })).toThrow("at least one")
  expect(() => loadPolicy({ roots: { a: { path: "relative" } } })).toThrow("absolute")
  expect(() => loadPolicy({ roots: { a: { path: root, aply: {} } } })).toThrow()
  expect(() => loadPolicy({ roots: { a: { path: join(root, "missing") } } })).toThrow()
  expect(labelsOf(loadPolicy({ roots: { a: { path: root } } }))).toEqual(["akasha", "akasha:a"])
})

describe("a request", () => {
  test("cannot bring code, a command or a path outside of the project", async () => {
    for (const extra of [
      { candidates: ["export const f = 1"] },
      { hypotheses: ["a.ts"] },
      { experimentFile: "a.akasha.ts" },
      { testCommand: ["sh"] },
    ]) {
      const refused = run(KINDS.experiment, { file: "a.ts", ...extra })
      await expect(refused).rejects.toThrow(PermanentFailure)
      await expect(refused).rejects.toThrow("refused the input")
    }
    await expect(run(KINDS.analyze, { path: ".." })).rejects.toThrow("outside")
    await expect(run(KINDS.analyze, { root: "other" })).rejects.toThrow("no project other")
    await expect(run(KINDS.analyze, { root: "constructor" })).rejects.toThrow("no project")
  })
  test("is answered with a summary", async () => {
    expect(await run(KINDS.analyze, {})).toMatchObject({
      files: 1,
      functions: 1,
      opportunities: [{ function: "a.ts#f", rule: "array/fuse-map-filter" }],
    })
  })
})

describe("applying", () => {
  const prepared = async () => {
    using akasha = new Akasha(root)
    const record = await akasha.experiment({ file: "a.ts", cases: 30, benchmark: false })
    const proposal = akasha.propose(record.id, record.candidates[1]!.id)
    return {
      experimentId: record.id,
      candidateId: proposal.candidateId,
      input: {
        proposalId: proposal.id,
        patchHash: proposal.patchHash,
        diff: proposal.diff,
        file: "a.ts",
        reason: "",
      },
    }
  }
  const source = () => readFile(join(root, "a.ts"), "utf8")
  const decided = { id: "task-1", state: "running", decidedBy: "person-1" }

  test("is off unless the operator turned it on, and then nothing is asked for", async () => {
    const { input, experimentId, candidateId } = await prepared()
    task = decided
    asked.length = 0
    await expect(run(KINDS.apply, input)).rejects.toThrow("may not change files")
    const result = await run(KINDS.propose, { experimentId, candidateId })
    expect(result).not.toHaveProperty("applyTaskId")
    expect(asked).toEqual([])
    expect(await source()).toBe(SOURCE)
  })

  test("needs a person's decision, whoever created the task", async () => {
    const { input } = await prepared()
    for (const [answer, code] of [
      [{ ...decided, decidedBy: null }, 200],
      [{ ...decided, id: "another-task" }, 200],
      [{}, 200],
      [decided, 404],
      [decided, 403],
    ] as const) {
      task = answer
      status = code
      await expect(run(KINDS.apply, input, {})).rejects.toThrow("nobody approved")
    }
    status = 503
    // Not knowing is not a refusal: the task may be tried again.
    await expect(run(KINDS.apply, input, {})).rejects.not.toBeInstanceOf(PermanentFailure)
    status = 200
    expect(await source()).toBe(SOURCE)
  })

  test("needs the diff that was read to be the one that is applied", async () => {
    const { input } = await prepared()
    task = decided
    const other = `${input.diff}+// harmless\n`
    const wrong = [
      { ...input, diff: other },
      {
        ...input,
        diff: other,
        patchHash: new Bun.CryptoHasher("sha256").update(other).digest("hex"),
      },
      { ...input, file: "b.ts" },
    ]
    for (const each of wrong) {
      await expect(run(KINDS.apply, each, {})).rejects.toThrow("in this task is not the one")
    }
    expect(await source()).toBe(SOURCE)
  })

  test("puts the file back when the project's tests fail", async () => {
    const { input } = await prepared()
    task = decided
    const failing = { test: [process.execPath, "-e", "process.exit(1)"] }
    await expect(run(KINDS.apply, input, failing)).rejects.toThrow("the tests failed")
    expect(await source()).toBe(SOURCE)
  })
})

test("the same words give the same task id, and it is a valid one", () => {
  expect(uuidFor("a")).toBe(uuidFor("a"))
  expect(uuidFor("a")).not.toBe(uuidFor("b"))
  expect(uuidFor("a")).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  )
})
