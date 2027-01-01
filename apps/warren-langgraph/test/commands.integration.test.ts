/**
 * An agent asks for commands inside a real task: proposed, decided by a person, run by a
 * worker, answered. Most tests use a stand-in for the sandbox worker; the last ones run
 * real containers and need WARREN_TEST_DOCKER=1. All need WARREN_TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { mkdtempSync, writeFileSync, chmodSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SQL } from "bun"
import { BaseChatModel } from "@langchain/core/language_models/chat_models"
import { AIMessage, type BaseMessage, ToolMessage } from "@langchain/core/messages"
import { END, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph"
import { ToolNode } from "@langchain/langgraph/prebuilt"
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres"
import { reveal, type TaskHandler, Worker } from "bunny-warren/worker"
import { generateToken, hashToken } from "../../warren/src/auth.ts"
import { ensureBootstrapAdmin } from "../../warren/src/bootstrap.ts"
import { startServer, type WarrenServer } from "../../warren/src/http/server.ts"
import { resetDatabase, until } from "../../warren/test/helpers.ts"
import { sweep } from "../../warren-sandbox/src/docker.ts"
import { sandboxHandler } from "../../warren-sandbox/src/handler.ts"
import { loadPolicy } from "../../warren-sandbox/src/policy.ts"
import { TEST_IMAGE } from "../../warren-sandbox/test/image.ts"
import { type Graph, langGraphHandler } from "../src/adapter.ts"
import { type CommandToolsOptions, commandTools } from "../src/commands.ts"
import { currentExecution } from "../src/execution.ts"

setDefaultTimeout(60_000)

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
const DOCKER = process.env["WARREN_TEST_DOCKER"] === "1"
type Call = { name: string; args: Record<string, unknown> }
type Next = Call | ((previous: string) => Call)

/** Makes each call in turn, then answers with what the last tool said. */
class ScriptedModel extends BaseChatModel {
  constructor(private readonly calls: readonly Next[]) {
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
    const last = String(messages.at(-1)?.content ?? "")
    const step = this.calls[asked]
    const next = typeof step === "function" ? step(last) : step
    const message = new AIMessage({
      ...(next === undefined
        ? { content: last }
        : { content: "", tool_calls: [{ id: `c${asked}`, name: next.name, args: next.args }] }),
      usage_metadata: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
    } as never)
    return { generations: [{ text: String(message.content), message }] }
  }
}

const run = (...command: string[]): Call => ({ name: "run_command", args: { command } })

describe.skipIf(DB_URL === undefined)("command tools", () => {
  let sql: SQL
  let saver: PostgresSaver
  const servers: WarrenServer[] = []
  const admin = generateToken()
  const realLog = console.log
  const engine = { bin: "docker", owner: `lgtest-${process.pid}` }

  async function call(base: string, method: string, path: string, token: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: (await res.json().catch(() => null)) as any }
  }

  async function setup(
    calls: readonly Next[],
    o: {
      kinds?: string[]
      tools?: Partial<CommandToolsOptions>
      sandbox?: TaskHandler
      probe?: (token: string, ctx: { base: string; id: string; owner: string }) => Promise<unknown>
      timeoutMs?: number
      /** Throws after the tool step this many times, as a crash would. */
      crashes?: number
    } = {},
  ) {
    const server = startServer({
      sql,
      host: "127.0.0.1",
      port: 0,
      rate: { perMinute: 100_000 },
      executionProposeKinds: o.kinds ?? ["sandbox.exec"],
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
    const p = await call(base, "POST", "/v1/projects", owner.token, {
      slug: `cmd-${Bun.randomUUIDv7().slice(-12)}`,
      name: "Commands",
    })
    const id: string = p.json.project.id
    const connect = async (handlers: Record<string, TaskHandler>, labels: string[]) => {
      const w = await mk("worker")
      await call(base, "PUT", `/v1/projects/${id}/members/${w.id}`, owner.token, { role: "member" })
      const worker = new Worker({
        url: `${base.replace("http", "ws")}/v1/worker/connect`,
        token: w.token,
        labels,
        handlers,
      })
      await worker.start()
      return worker
    }
    const ran: unknown[] = []
    const model = new ScriptedModel(calls)
    const node = new ToolNode(
      commandTools({ warren: { baseUrl: base }, profile: "shell", pollMs: 50, ...o.tools }),
    )
    let crashes = o.crashes ?? 0
    const graph = new StateGraph(MessagesAnnotation)
      .addNode("agent", async (state, config) => ({
        messages: [await model.invoke(state.messages, config)],
      }))
      .addNode("tools", async (state, config) => {
        await o.probe?.(reveal(currentExecution()!.credential), { base, id, owner: owner.token })
        const out = await node.invoke(state, config)
        if (crashes-- > 0) throw new Error("the worker crashed before saving")
        return out
      })
      .addEdge(START, "agent")
      .addConditionalEdges("agent", (s) =>
        (s.messages.at(-1) as AIMessage).tool_calls?.length ? "tools" : END,
      )
      .addEdge("tools", "agent")
      .compile({ checkpointer: saver }) as unknown as Graph
    const limits = {
      maxTokens: 10_000,
      maxModelCalls: 12,
      maxSteps: 30,
      timeoutMs: o.timeoutMs ?? 30_000,
    }
    const workers = [
      await connect({ agent: langGraphHandler({ graph, warren: { baseUrl: base }, limits }) }, [
        "agents",
      ]),
      await connect(
        {
          "sandbox.exec": async (ctx) => {
            ran.push(ctx.task.input)
            if (o.sandbox !== undefined) return o.sandbox(ctx)
            const text = (ctx.task.input["command"] as string[]).join(" ")
            return { outcome: "exited", exitCode: 0, stdout: `ran ${text}`, stderr: "" }
          },
        },
        ["sandbox:shell"],
      ),
    ]
    const tasks = `/v1/projects/${id}/tasks`
    const get = async (taskId: string) =>
      (await call(base, "GET", `${tasks}/${taskId}`, owner.token)).json.task
    const proposals = async (): Promise<{ id: string; state: string }[]> =>
      (await sql`
        SELECT id, state FROM task WHERE project_id = ${id} AND kind = 'sandbox.exec'
        ORDER BY created_at`) as any
    /** Waits for the nth proposed command and decides on it. */
    const decide = async (n: number, what: "approve" | "reject", note?: string) => {
      await until(async () => (await proposals()).length >= n, 20_000)
      const one = (await proposals())[n - 1]!
      const r = await call(
        base,
        "POST",
        `${tasks}/${one.id}/${what}`,
        owner.token,
        note === undefined ? undefined : { note },
      )
      expect(r.status).toBe(200)
      return one.id
    }
    const start = async (): Promise<string> => {
      const t = await call(base, "POST", tasks, owner.token, {
        kind: "agent",
        requiredLabels: ["agents"],
        input: { input: { messages: [{ role: "user", content: "check it" }] } },
      })
      return t.json.task.id
    }
    const done = async (taskId: string) => {
      const over = ["succeeded", "failed", "cancelled"]
      await until(async () => over.includes((await get(taskId)).state), 45_000)
      return get(taskId)
    }
    const answers = (task: any): string[] =>
      task.result.output.messages
        .filter((m: any) => m.id.at(-1) === "ToolMessage")
        .map((m: any) => m.kwargs.content as string)
    return {
      base,
      id,
      owner,
      tasks,
      ran,
      start,
      done,
      decide,
      proposals,
      answers,
      get,
      async [Symbol.asyncDispose]() {
        for (const w of workers) await w[Symbol.asyncDispose]()
      },
    }
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    saver = PostgresSaver.fromConnString(DB_URL!, { schema: "langgraph_commands_test" })
    await saver.setup()
  })
  afterAll(async () => {
    for (const server of servers) await server[Symbol.asyncDispose]()
    if (DOCKER) await sweep(engine)
    await saver?.end()
    await sql?.close()
    console.log = realLog
  })

  test("a command runs only after a person approves it, and its output reaches the agent", async () => {
    await using s = await setup([run("bun", "test")])
    const task = await s.start()
    await until(async () => (await s.proposals()).length === 1, 20_000)
    await Bun.sleep(500)
    expect((await s.proposals())[0]!.state).toBe("proposed")
    expect(s.ran).toEqual([])
    const child = await s.decide(1, "approve")
    const end = await s.done(task)
    expect(end.state).toBe("succeeded")
    expect(s.answers(end)[0]).toContain("exit code 0")
    expect(s.answers(end)[0]).toContain("ran bun test")
    expect(s.ran).toEqual([{ profile: "shell", command: ["bun", "test"] }])
    // Both tasks are one line of work, and the event names the task that asked.
    expect((await s.get(child)).correlationId).toBe(end.correlationId)
    const events = JSON.stringify(
      await sql`SELECT envelope FROM event_log WHERE project_id = ${s.id} AND type = 'warren.task.created'`,
    )
    expect(events).toContain("parentTaskId")
  })

  test("a rejection reaches the agent with the person's note, and nothing runs", async () => {
    await using s = await setup([run("rm", "-rf", "/")])
    const task = await s.start()
    await s.decide(1, "reject", "too broad")
    const answer = s.answers(await s.done(task))[0]!
    expect(answer).toContain("rejected")
    expect(answer).toContain("too broad")
    expect(s.ran).toEqual([])
  })

  test("a step repeated after a crash finds the command it asked for: one approval, one run", async () => {
    await using s = await setup([run("make", "check")], { crashes: 1 })
    const task = await s.start()
    await s.decide(1, "approve")
    const end = await s.done(task)
    expect(end.state).toBe("succeeded")
    expect(end.attempt).toBe(2)
    expect(await s.proposals()).toHaveLength(1)
    expect(s.ran).toHaveLength(1)
    expect(s.answers(end)[0]).toContain("ran make check")
  })

  test("the same command asked for twice by the agent is two commands", async () => {
    await using s = await setup([run("date"), run("date")])
    const task = await s.start()
    await s.decide(1, "approve")
    await s.decide(2, "approve")
    await s.done(task)
    expect(s.ran).toHaveLength(2)
  })

  test("a slow approval does not hold the agent: it can ask again by id", async () => {
    await using s = await setup(
      [
        run("lint"),
        (said) => ({
          name: "command_result",
          args: { id: /Its id is ([0-9a-f-]{36})/.exec(said)![1]! },
        }),
      ],
      { tools: { waitMs: 700 } },
    )
    const task = await s.start()
    await until(async () => (await s.proposals()).length === 1, 20_000)
    await Bun.sleep(800)
    await s.decide(1, "approve")
    const said = s.answers(await s.done(task))
    expect(said[0]).toContain("still waiting for a person")
    expect(said[1]).toContain("ran lint")
    expect(s.ran).toHaveLength(1)
  })

  test("cancelling the agent's task cancels the command it was waiting for", async () => {
    await using s = await setup([run("sleep", "9")])
    const task = await s.start()
    await until(async () => (await s.proposals()).length === 1, 20_000)
    await call(s.base, "POST", `${s.tasks}/${task}/cancel`, s.owner.token)
    expect((await s.done(task)).state).toBe("cancelled")
    await until(async () => (await s.proposals())[0]!.state === "cancelled", 10_000)
    expect(s.ran).toEqual([])
  })

  test("long output is shown to the agent from both ends", async () => {
    await using s = await setup([run("big")], {
      tools: { maxOutputChars: 400 },
      sandbox: async () => ({
        outcome: "exited",
        exitCode: 1,
        stdout: `first${"x".repeat(5000)}last`,
        stderr: "",
      }),
    })
    const task = await s.start()
    await s.decide(1, "approve")
    const answer = s.answers(await s.done(task))[0]!
    expect(answer).toContain("exit code 1")
    expect(answer).toContain("first")
    expect(answer).toContain("last")
    expect(answer.length).toBeLessThan(700)
  })

  test("the credential proposes the named kind and reaches no other task", async () => {
    const got: Record<string, unknown> = {}
    await using s = await setup([run("true")], {
      probe: async (token, { base, id, owner }) => {
        const tasks = `/v1/projects/${id}/tasks`
        const other = Bun.randomUUIDv7()
        await call(base, "POST", tasks, owner, {
          id: other,
          kind: "sandbox.exec",
          requiredLabels: ["nobody"],
        })
        const mine = Bun.randomUUIDv7()
        const post = (body: unknown) => call(base, "POST", tasks, token, body)
        got["otherKind"] = (await post({ kind: "deploy" })).status
        const made = await post({ id: mine, kind: "sandbox.exec", requiredLabels: ["nobody"] })
        got["proposed"] = [made.status, made.json.task.state]
        got["readOwn"] = (await call(base, "GET", `${tasks}/${mine}`, token)).status
        got["approveOwn"] = (await call(base, "POST", `${tasks}/${mine}/approve`, token)).status
        got["cancelOwn"] = (await call(base, "POST", `${tasks}/${mine}/cancel`, token)).status
        got["readOther"] = (await call(base, "GET", `${tasks}/${other}`, token)).status
        got["cancelOther"] = (await call(base, "POST", `${tasks}/${other}/cancel`, token)).status
        got["takeOther"] = (await post({ id: other, kind: "sandbox.exec" })).status
        got["events"] = (await call(base, "GET", `/v1/projects/${id}/events`, token)).status
        got["otherState"] = (await call(base, "GET", `${tasks}/${other}`, owner)).json.task.state
      },
    })
    const task = await s.start()
    await s.decide(3, "approve")
    await s.done(task)
    expect(got).toEqual({
      otherKind: 403,
      proposed: [201, "proposed"],
      readOwn: 200,
      approveOwn: 403,
      cancelOwn: 200,
      readOther: 404,
      cancelOther: 404,
      takeOther: 409,
      events: 403,
      otherState: "queued",
    })
  })

  test("without the operator's setting nothing can be proposed", async () => {
    let status = 0
    await using s = await setup([run("true")], {
      kinds: [],
      probe: async (token, { base, id }) => {
        status = (
          await call(base, "POST", `/v1/projects/${id}/tasks`, token, { kind: "sandbox.exec" })
        ).status
      },
    })
    await s.done(await s.start())
    expect(status).toBe(403)
    expect(await s.proposals()).toEqual([])
  })

  describe.skipIf(!DOCKER)("in real containers", () => {
    test("an agent turns an edit into a patch without touching the repository", async () => {
      const workspace = mkdtempSync(join(tmpdir(), "lg-ws-"))
      writeFileSync(join(workspace, "greeting.txt"), "helo\n")
      chmodSync(workspace, 0o755)
      chmodSync(join(workspace, "greeting.txt"), 0o644)
      const policy = loadPolicy({
        profiles: {
          shell: {
            image: TEST_IMAGE,
            workspace: "read-only",
            limits: { timeoutMs: 20_000, memoryMb: 64, cpus: 1, pids: 32, outputBytes: 4000 },
          },
        },
        workspaceRoots: [workspace],
      })
      const edit =
        "cp -r /workspace /tmp/w && sed -i s/helo/hello/ /tmp/w/greeting.txt && diff -u /workspace/greeting.txt /tmp/w/greeting.txt"
      await using s = await setup([run("sh", "-c", edit)], {
        tools: { workspace },
        sandbox: sandboxHandler(engine, policy),
      })
      const task = await s.start()
      await s.decide(1, "approve")
      const answer = s.answers(await s.done(task))[0]!
      expect(answer).toContain("-helo")
      expect(answer).toContain("+hello")
      expect(await Bun.file(join(workspace, "greeting.txt")).text()).toBe("helo\n")
    })
  })
})
