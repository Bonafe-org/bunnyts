/**
 * The repository tools inside a real task: a scripted agent answers a question about the
 * code from the index alone, with the credential of its own execution.
 * Skipped unless WARREN_TEST_DATABASE_URL is set.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { BaseChatModel } from "@langchain/core/language_models/chat_models"
import { AIMessage, type BaseMessage, ToolMessage } from "@langchain/core/messages"
import { END, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph"
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres"
import { reveal, Worker } from "bunny-warren/worker"
import { generateToken, hashToken } from "../../warren/src/auth.ts"
import { ensureBootstrapAdmin } from "../../warren/src/bootstrap.ts"
import { startServer, type WarrenServer } from "../../warren/src/http/server.ts"
import { resetDatabase, until } from "../../warren/test/helpers.ts"
import { type Graph, langGraphHandler } from "../src/adapter.ts"
import { currentExecution } from "../src/execution.ts"
import { repositoryTools } from "../src/tools.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
const SCHEMA = "langgraph_tools_test"
const HASH = "a".repeat(64)

type Call = { name: string; args: Record<string, unknown> }

/** Asks for each tool call in turn, then answers with what the last tool said. */
class ScriptedModel extends BaseChatModel {
  constructor(private readonly calls: readonly Call[]) {
    super({})
  }
  _llmType(): string {
    return "scripted"
  }
  override getLsParams(): any {
    return { ls_provider: "acme", ls_model_name: "acme-large", ls_model_type: "chat" }
  }
  async _generate(messages: BaseMessage[]): Promise<any> {
    const asked = messages.filter((m) => m instanceof ToolMessage).length
    const next = this.calls[asked]
    const fields =
      next === undefined
        ? { content: String(messages.at(-1)?.content ?? "") }
        : { content: "", tool_calls: [{ id: `c${asked}`, name: next.name, args: next.args }] }
    const message = new AIMessage({
      ...fields,
      usage_metadata: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
    } as never)
    return { generations: [{ text: String(message.content), message }] }
  }
}

describe.skipIf(DB_URL === undefined)("repository tools", () => {
  let sql: SQL
  let saver: PostgresSaver
  const servers: WarrenServer[] = []
  const admin = generateToken()
  const realLog = console.log
  /** Execution tokens the test's own tool saw, to look for them where they must not be. */
  const seen: string[] = []

  async function call(base: string, method: string, path: string, token: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: (await res.json().catch(() => null)) as any }
  }

  /** A Warren, a project with a small index, and a worker whose agent has the tools. */
  async function setup(calls: readonly Call[], open = true) {
    const server = startServer({
      sql,
      host: "127.0.0.1",
      port: 0,
      executionRepositoryRead: open,
      hub: { heartbeatMs: 100, leaseTtlMs: 3000, sweepMs: 100 },
    })
    servers.push(server)
    const base = `http://127.0.0.1:${server.port}`
    const mk = async (kind: string) => {
      const r = await call(base, "POST", "/v1/actors", admin, {
        kind,
        name: `${kind}-${Bun.randomUUIDv7().slice(-12)}`,
      })
      return { id: r.json.actor.id as string, token: r.json.token as string }
    }
    const owner = await mk("human")
    const w = await mk("worker")
    const project = async () => {
      const p = await call(base, "POST", "/v1/projects", owner.token, {
        slug: `rt-${Bun.randomUUIDv7().slice(-12)}`,
        name: "Tools",
      })
      return p.json.project.id as string
    }
    const id = await project()
    const other = await project()
    await call(base, "PUT", `/v1/projects/${id}/members/${w.id}`, owner.token, { role: "member" })

    const repos = `/v1/projects/${id}/repositories`
    const rid = (await call(base, "POST", repos, owner.token, { name: "app" })).json.repository.id
    const sid = (await call(base, "POST", `${repos}/${rid}/snapshots`, owner.token, {})).json
      .snapshot.id
    const file = (path: string, symbols: unknown[], edges: unknown[]) => ({
      path,
      hash: HASH,
      bytes: 100,
      language: "typescript",
      symbols,
      edges,
    })
    const stored = await call(base, "POST", `${repos}/${rid}/snapshots/${sid}/batch`, owner.token, {
      files: [
        file(
          "src/util.ts",
          [{ name: "helper", kind: "function", exported: true, startLine: 3, endLine: 9 }],
          [],
        ),
        file(
          "src/app.ts",
          [{ name: "createApp", kind: "function", exported: true, startLine: 12, endLine: 40 }],
          [
            { specifier: "./util.ts", kind: "import", toPath: "src/util.ts" },
            { specifier: "zod", kind: "import" },
          ],
        ),
        file("src/main.ts", [], [{ specifier: "./app.ts", kind: "import", toPath: "src/app.ts" }]),
      ],
    })
    expect(stored.status).toBe(200)
    await call(base, "POST", `${repos}/${rid}/snapshots/${sid}/complete`, owner.token)

    const tools = repositoryTools({ warren: { baseUrl: base }, repository: "app" })
    const byName = new Map<string, { invoke(args: unknown): Promise<unknown> }>(
      tools.map((t) => [t.name, t]),
    )
    /** What the execution credential gets when used directly, outside the tools. */
    const direct: Record<string, number> = {}
    const model = new ScriptedModel(calls)
    const graph = new StateGraph(MessagesAnnotation)
      .addNode("agent", async (state, config) => ({
        messages: [await model.invoke(state.messages, config)],
      }))
      .addNode("tools", async (state) => {
        const last = state.messages.at(-1) as AIMessage
        const out: ToolMessage[] = []
        for (const c of last.tool_calls ?? []) {
          let content: string
          if (c.name === "probe") {
            const token = reveal(currentExecution()!.credential)
            seen.push(token)
            for (const [label, method, path] of [
              ["ownIndex", "GET", `${repos}/${rid}/symbols?q=helper`],
              ["otherProject", "GET", `/v1/projects/${other}/repositories`],
              ["writeIndex", "POST", repos],
              ["startSnapshot", "POST", `${repos}/${rid}/snapshots`],
              ["tasks", "GET", `/v1/projects/${id}/tasks`],
              ["project", "GET", `/v1/projects/${id}`],
            ] as const) {
              direct[label] = (
                await call(base, method, path, token, method === "POST" ? {} : undefined)
              ).status
            }
            content = "probed"
          } else {
            content = String(await byName.get(c.name)!.invoke(c.args))
          }
          out.push(new ToolMessage({ tool_call_id: c.id!, content }))
        }
        return { messages: out }
      })
      .addEdge(START, "agent")
      .addConditionalEdges("agent", (s) =>
        (s.messages.at(-1) as AIMessage).tool_calls?.length ? "tools" : END,
      )
      .addEdge("tools", "agent")
      .compile({ checkpointer: saver }) as unknown as Graph

    const worker = new Worker({
      url: `${base.replace("http", "ws")}/v1/worker/connect`,
      token: w.token,
      handlers: {
        agent: langGraphHandler({
          graph,
          warren: { baseUrl: base },
          limits: { maxTokens: 10_000, maxModelCalls: 12, maxSteps: 30, timeoutMs: 20_000 },
        }),
      },
    })
    await worker.start()
    return {
      worker,
      tools,
      direct,
      /** Runs the agent and returns what each tool call answered, in order. */
      run: async (): Promise<string[]> => {
        const t = await call(base, "POST", `/v1/projects/${id}/tasks`, owner.token, {
          kind: "agent",
          input: { input: { messages: [{ role: "user", content: "question" }] } },
        })
        const taskId = t.json.task.id as string
        const get = async () =>
          (await call(base, "GET", `/v1/projects/${id}/tasks/${taskId}`, owner.token)).json.task
        await until(
          async () => ["succeeded", "failed", "cancelled"].includes((await get()).state),
          15_000,
        )
        const task = await get()
        expect(task.state).toBe("succeeded")
        return task.result.output.messages
          .filter((m: any) => m.id.at(-1) === "ToolMessage")
          .map((m: any) => m.kwargs.content as string)
      },
    }
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    saver = PostgresSaver.fromConnString(DB_URL!, { schema: SCHEMA })
    await saver.setup()
  })

  afterAll(async () => {
    for (const server of servers) await server[Symbol.asyncDispose]()
    await saver?.end()
    await sql?.close()
    console.log = realLog
  })

  test("an agent answers questions about the code from the index alone", async () => {
    const s = await setup([
      { name: "search_symbols", args: { query: "createapp" } },
      { name: "file_outline", args: { path: "src/app.ts" } },
      { name: "file_dependencies", args: { path: "src/app.ts" } },
      { name: "file_dependents", args: { path: "src/util.ts" } },
      { name: "change_impact", args: { path: "src/util.ts" } },
      { name: "list_files", args: { prefix: "src/" } },
      { name: "find_relevant_files", args: { question: "what calls the helper function?" } },
    ])
    await using _ = s.worker
    expect(await s.run()).toEqual([
      "src/app.ts:12 export function createApp",
      "src/app.ts (typescript, 100 bytes)\n12-40 export function createApp",
      "import ./util.ts -> src/util.ts\nimport zod",
      "src/app.ts",
      "1 src/app.ts\n2 src/main.ts",
      "src/app.ts\nsrc/main.ts\nsrc/util.ts",
      [
        "## src/util.ts (100 bytes): declares helper",
        "3-9 export function helper",
        "",
        "## src/app.ts (100 bytes): imports src/util.ts",
        "12-40 export function createApp",
      ].join("\n"),
    ])
  })

  test("what the index does not have is told to the agent, not thrown", async () => {
    const s = await setup([
      { name: "file_outline", args: { path: "src/nope.ts" } },
      { name: "search_symbols", args: { query: "nothingLikeThis" } },
      { name: "file_dependents", args: { path: "src/main.ts" } },
      { name: "file_outline", args: { path: "../outside.ts" } },
    ])
    await using _ = s.worker
    const answers = await s.run()
    expect(answers.slice(0, 3)).toEqual([
      "not in the index",
      "no symbol with that name",
      "no file imports it",
    ])
    expect(answers[3]).toStartWith("invalid request")
  })

  test("the execution credential reads its own project's index and nothing more", async () => {
    const s = await setup([{ name: "probe", args: {} }])
    await using _ = s.worker
    await s.run()
    expect(s.direct).toEqual({
      ownIndex: 200,
      otherProject: 403,
      writeIndex: 403,
      startSnapshot: 403,
      tasks: 403,
      project: 403,
    })
  })

  test("without the operator's switch the index stays closed to executions", async () => {
    const s = await setup(
      [
        { name: "probe", args: {} },
        { name: "search_symbols", args: { query: "helper" } },
      ],
      false,
    )
    await using _ = s.worker
    const answers = await s.run()
    expect(s.direct["ownIndex"]).toBe(403)
    expect(answers[1]).toBe("the repository index is not open to this task (ask an operator)")
  })

  test("outside a task the tools have no credential and say so", async () => {
    const s = await setup([])
    await using _ = s.worker
    const search = s.tools.find((t) => t.name === "search_symbols")!
    expect(String(await search.invoke({ query: "helper" }))).toBe(
      "this tool only works inside a Warren task",
    )
  })

  test("the credential is not written into the graph's checkpoints", async () => {
    expect(seen.length).toBeGreaterThan(0)
    for (const token of seen) {
      for (const [table, column] of [
        ["checkpoints", "checkpoint::text || metadata::text"],
        ["checkpoint_writes", "encode(blob, 'escape')"],
        ["checkpoint_blobs", "coalesce(encode(blob, 'escape'), '')"],
      ] as const) {
        const rows = await sql.unsafe(
          `SELECT count(*)::int AS n FROM ${SCHEMA}.${table} WHERE position($1 in ${column}) > 0`,
          [token],
        )
        expect(rows[0].n).toBe(0)
      }
    }
  })

  test("a plain-HTTP Warren on another host is refused before any token is sent", () => {
    expect(() =>
      repositoryTools({ warren: { baseUrl: "http://warren.example.com" }, repository: "app" }),
    ).toThrow()
  })
})
