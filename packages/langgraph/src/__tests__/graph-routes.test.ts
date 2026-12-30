/** `graphRoutes` with real graphs and checkpointers. */

import { afterAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Bunny } from "@bunnyts/core"
import {
  Annotation,
  type BaseCheckpointSaver,
  END,
  MemorySaver,
  START,
  StateGraph,
  interrupt,
} from "@langchain/langgraph"
import * as z from "zod"
import { graphRoutes } from "../index.ts"
import { bunSqliteSaver } from "../sqlite.ts"

const State = Annotation.Root({
  count: Annotation<number>({ reducer: (total, more) => total + more, default: () => 0 }),
  approved: Annotation<string>(),
})

/** Adds to a counter that the thread keeps. */
const counter = (checkpointer: BaseCheckpointSaver | undefined) =>
  new StateGraph(State)
    .addNode("add", () => ({}))
    .addEdge(START, "add")
    .addEdge("add", END)
    .compile({ ...(checkpointer && { checkpointer }) })

/** Stops to ask a person, and records the answer. */
const approval = (checkpointer: BaseCheckpointSaver) =>
  new StateGraph(State)
    .addNode("ask", () => ({ approved: interrupt({ question: "Send it?" }) as string }))
    .addEdge(START, "ask")
    .addEdge("ask", END)
    .compile({ checkpointer })

const Input = z.object({ count: z.number().int().min(0).max(100) })
const owner = ({ req }: { req: Request }) => req.headers.get("x-user") ?? ""

type App = { fetch(req: Request): Response | Promise<Response> }
async function call(app: App, method: string, path: string, user: string | null, body?: unknown) {
  const res = await app.fetch(
    new Request(`http://local${path}`, {
      method,
      headers: {
        ...(body !== undefined && { "content-type": "application/json" }),
        ...(user !== null && { "x-user": user }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  )
  const text = await res.text()
  const json: unknown = res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text
  return { status: res.status, json, text }
}

const counterApp = (checkpointer: BaseCheckpointSaver = new MemorySaver()) =>
  new Bunny()
    .router({ c: graphRoutes("/c", counter(checkpointer), { owner, input: Input }) })
    .build()

describe("graphRoutes", () => {
  test("a thread keeps its state between runs", async () => {
    const app = counterApp()
    const first = await call(app, "POST", "/c/threads/t1/runs", "ada", { input: { count: 2 } })
    expect(first).toMatchObject({ status: 200, json: { count: 2 } })
    const second = await call(app, "POST", "/c/threads/t1/runs", "ada", { input: { count: 3 } })
    expect(second.json).toMatchObject({ count: 5 })
    const state = await call(app, "GET", "/c/threads/t1/state", "ada")
    expect(state).toMatchObject({
      status: 200,
      json: { values: { count: 5 }, next: [], interrupts: [] },
    })
  })

  test("the same id from two callers is two threads, and neither sees the other's", async () => {
    const app = counterApp()
    await call(app, "POST", "/c/threads/shared/runs", "ada", { input: { count: 7 } })
    const bob = await call(app, "POST", "/c/threads/shared/runs", "bob", { input: { count: 1 } })
    expect(bob.json).toMatchObject({ count: 1 })

    await call(app, "POST", "/c/threads/only-ada/runs", "ada", { input: { count: 9 } })
    expect((await call(app, "GET", "/c/threads/only-ada/state", "bob")).status).toBe(404)
    // An owner can't be shaped to land on someone else's thread.
    for (const forged of ['ada","only-ada', "ada:only-ada", '["ada"']) {
      expect((await call(app, "GET", "/c/threads/only-ada/state", forged)).status).toBe(404)
    }
    expect((await call(app, "GET", "/c/threads/only-ada/state", "ada")).json).toMatchObject({
      values: { count: 9 },
    })
  })

  test("refuses a caller without an owner, on every route", async () => {
    const app = counterApp()
    const requests = [
      ["POST", "/c/threads/t1/runs", { input: { count: 1 } }],
      ["POST", "/c/threads/t1/runs/stream", { input: { count: 1 } }],
      ["GET", "/c/threads/t1/state", undefined],
      ["DELETE", "/c/threads/t1", undefined],
    ] as const
    for (const [method, path, body] of requests) {
      expect((await call(app, method, path, null, body)).status).toBe(401)
    }
  })

  test("refuses ids and bodies it can't vouch for", async () => {
    const app = counterApp()
    const run = (id: string, body: unknown) =>
      call(app, "POST", `/c/threads/${id}/runs`, "ada", body)
    expect((await run("a.b", { input: { count: 1 } })).status).toBe(400)
    expect((await run("x".repeat(129), { input: { count: 1 } })).status).toBe(400)
    expect((await run("t1", { input: { count: 1 }, resume: "yes" })).status).toBe(400)
    expect((await run("t1", {})).status).toBe(400)
    expect((await run("t1", [])).status).toBe(400)
    // No `resume` schema was given, so nothing a client sends reaches an interrupt.
    expect((await run("t1", { resume: "yes" })).status).toBe(400)
    const invalid = await run("t1", { input: { count: 1000 } })
    expect(invalid.status).toBe(400)
    expect(invalid.text).toContain("count")
    // The thread id is the routes' to set.
    const smuggled = await run("t1", { input: { count: 1 }, configurable: { thread_id: "x" } })
    expect(smuggled.status).toBe(200)
    expect((await call(app, "GET", "/c/threads/t1/state", "ada")).status).toBe(200)
  })

  test("an interrupt is answered with `resume`, checked by its schema", async () => {
    const app = new Bunny()
      .router({
        a: graphRoutes("/a", approval(new MemorySaver()), {
          owner,
          input: Input,
          resume: z.enum(["yes", "no"]),
        }),
      })
      .build()
    const started = await call(app, "POST", "/a/threads/t1/runs", "ada", { input: { count: 0 } })
    expect(started.json).toMatchObject({ __interrupt__: [{ value: { question: "Send it?" } }] })
    const waiting = await call(app, "GET", "/a/threads/t1/state", "ada")
    expect(waiting.json).toMatchObject({
      next: ["ask"],
      interrupts: [{ value: { question: "Send it?" } }],
    })

    const run = (user: string, body: unknown) => call(app, "POST", "/a/threads/t1/runs", user, body)
    expect((await run("ada", { resume: "maybe" })).status).toBe(400)
    // Someone else's answer goes to their own, empty thread.
    expect((await run("bob", { resume: "yes" })).json).not.toMatchObject({ approved: "yes" })
    expect((await run("ada", { resume: "yes" })).json).toMatchObject({ approved: "yes" })
    expect((await call(app, "GET", "/a/threads/t1/state", "ada")).json).toMatchObject({
      values: { approved: "yes" },
      next: [],
      interrupts: [],
    })
  })

  test("streams a thread, interrupts included", async () => {
    const app = new Bunny()
      .router({ a: graphRoutes("/a", approval(new MemorySaver()), { owner, input: Input }) })
      .build()
    const { status, text } = await call(app, "POST", "/a/threads/t1/runs/stream", "ada", {
      input: { count: 0 },
    })
    expect(status).toBe(200)
    expect(text).toContain("event: updates")
    expect(text).toContain("Send it?")
    expect(text).toContain("event: end")
  })

  test("deletes only the caller's thread", async () => {
    const app = counterApp()
    await call(app, "POST", "/c/threads/t1/runs", "ada", { input: { count: 4 } })
    expect((await call(app, "DELETE", "/c/threads/t1", "bob")).status).toBe(204)
    expect((await call(app, "GET", "/c/threads/t1/state", "ada")).status).toBe(200)
    expect((await call(app, "DELETE", "/c/threads/t1", "ada")).status).toBe(204)
    expect((await call(app, "GET", "/c/threads/t1/state", "ada")).status).toBe(404)
  })

  test("refuses a graph that can't keep a thread", () => {
    expect(() => graphRoutes("/c", counter(undefined), { owner, input: Input })).toThrow(
      "checkpointer",
    )
    expect(() => graphRoutes("c", counter(new MemorySaver()), { owner, input: Input })).toThrow(
      "prefix",
    )
  })
})

describe("bunSqliteSaver", () => {
  let dir = ""
  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  test("threads and pending interrupts survive a restart", async () => {
    dir = await mkdtemp(join(tmpdir(), "bunny-graph-"))
    const path = join(dir, "nested", "graph.sqlite")
    const approvalApp = (saver: BaseCheckpointSaver) =>
      new Bunny()
        .router({
          c: graphRoutes("/c", counter(saver), { owner, input: Input }),
          a: graphRoutes("/a", approval(saver), { owner, input: Input, resume: z.string() }),
        })
        .build()
    {
      using saver = bunSqliteSaver({ path })
      const app = approvalApp(saver)
      await call(app, "POST", "/c/threads/t1/runs", "ada", { input: { count: 6 } })
      await call(app, "POST", "/a/threads/t2/runs", "ada", { input: { count: 0 } })
    }
    using saver = bunSqliteSaver({ path })
    const app = approvalApp(saver)
    expect((await call(app, "GET", "/c/threads/t1/state", "ada")).json).toMatchObject({
      values: { count: 6 },
    })
    const resumed = await call(app, "POST", "/a/threads/t2/runs", "ada", { resume: "yes" })
    expect(resumed.json).toMatchObject({ approved: "yes" })
    expect((await call(app, "DELETE", "/c/threads/t1", "ada")).status).toBe(204)
    expect((await call(app, "GET", "/c/threads/t1/state", "ada")).status).toBe(404)
  })
})
