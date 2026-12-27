/**
 * The adapter against a real Warren control plane and PostgreSQL, with a scripted model:
 * no provider is called. Skipped unless WARREN_TEST_DATABASE_URL is set.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { BaseChatModel } from "@langchain/core/language_models/chat_models"
import { AIMessage, type BaseMessage, ToolMessage } from "@langchain/core/messages"
import { END, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph"
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres"
import { Redacted, Worker } from "bunny-warren/worker"
import { generateToken, hashToken } from "../../warren/src/auth.ts"
import { ensureBootstrapAdmin } from "../../warren/src/bootstrap.ts"
import { startServer, type WarrenServer } from "../../warren/src/http/server.ts"
import { resetDatabase, until } from "../../warren/test/helpers.ts"
import { type Graph, langGraphHandler, type Limits } from "../src/adapter.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]

type Script = (call: number, signal: AbortSignal | undefined) => AIMessage | Promise<AIMessage>

class ScriptedModel extends BaseChatModel {
  calls = 0
  constructor(private readonly script: Script) {
    super({})
  }
  _llmType(): string {
    return "scripted"
  }
  override getLsParams(): any {
    return { ls_provider: "acme", ls_model_name: "acme-large", ls_model_type: "chat" }
  }
  async _generate(_: BaseMessage[], options: { signal?: AbortSignal }): Promise<any> {
    const message = await this.script(++this.calls, options.signal)
    return { generations: [{ text: String(message.content), message }] }
  }
}

const usage = (input: number, output: number, cacheRead = 0) => ({
  input_tokens: input,
  output_tokens: output,
  total_tokens: input + output,
  input_token_details: { cache_read: cacheRead },
})
// The message types do not accept usage_metadata on this constructor form, so it is cast.
const ai = (fields: Record<string, unknown>): AIMessage => new AIMessage(fields as never)
const toolCall = (u = usage(120, 30, 20)) =>
  ai({
    content: "",
    tool_calls: [{ id: "c1", name: "add", args: { a: 2, b: 3 } }],
    usage_metadata: u,
  })
const answer = (u = usage(200, 10)) => ai({ content: "5", usage_metadata: u })
/** Calls the tool once, then answers. */
const twoStep: Script = (n) => (n === 1 ? toolCall() : answer())

describe.skipIf(DB_URL === undefined)("LangGraph adapter", () => {
  let sql: SQL
  let saver: PostgresSaver
  let server: WarrenServer
  let base: string
  const admin = generateToken()
  const realLog = console.log
  const CEILING: Limits = { maxTokens: 10_000, maxModelCalls: 5, maxSteps: 12, timeoutMs: 20_000 }

  async function call(method: string, path: string, token: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: (await res.json()) as any }
  }

  /** An agent loop: model, then its tool, then the model again until it stops asking. */
  function agentGraph(model: ScriptedModel, tool: (args: any) => Promise<string>): Graph {
    return new StateGraph(MessagesAnnotation)
      .addNode("agent", async (state, config) => ({
        messages: [await model.invoke(state.messages, config)],
      }))
      .addNode("tools", async (state) => {
        const last = state.messages.at(-1) as AIMessage
        const out: ToolMessage[] = []
        for (const c of last.tool_calls ?? []) {
          out.push(new ToolMessage({ tool_call_id: c.id!, content: await tool(c.args) }))
        }
        return { messages: out }
      })
      .addEdge(START, "agent")
      .addConditionalEdges("agent", (s) =>
        (s.messages.at(-1) as AIMessage).tool_calls?.length ? "tools" : END,
      )
      .addEdge("tools", "agent")
      .compile({ checkpointer: saver }) as unknown as Graph
  }

  /** A project with an owner and a connected worker running `script`. */
  async function setup(
    script: Script,
    tool: (args: any) => Promise<string> = async ({ a, b }) => String(a + b),
    pacing?: { priority: "normal" },
  ) {
    const mk = async (kind: string) => {
      const r = await call("POST", "/v1/actors", admin, {
        kind,
        name: `${kind}-${Bun.randomUUIDv7().slice(-12)}`,
      })
      return { id: r.json.actor.id as string, token: r.json.token as string }
    }
    const owner = await mk("human")
    const w = await mk("worker")
    const p = await call("POST", "/v1/projects", owner.token, {
      slug: `lg-${Bun.randomUUIDv7().slice(-12)}`,
      name: "LG",
    })
    const id: string = p.json.project.id
    await call("PUT", `/v1/projects/${id}/members/${w.id}`, owner.token, { role: "member" })
    const model = new ScriptedModel(script)
    const handler = langGraphHandler({
      graph: agentGraph(model, tool),
      warren: { baseUrl: base },
      limits: CEILING,
      ...(pacing && { pacing }),
    })
    const worker = new Worker({
      url: `${base.replace("http", "ws")}/v1/worker/connect`,
      token: w.token,
      handlers: { agent: handler },
    })
    await worker.start()
    const get = async (taskId: string) =>
      (await call("GET", `/v1/projects/${id}/tasks/${taskId}`, owner.token)).json.task
    return {
      id,
      owner,
      model,
      handler,
      worker,
      get,
      run: async (input: Record<string, unknown> = {}) => {
        const t = await call("POST", `/v1/projects/${id}/tasks`, owner.token, {
          kind: "agent",
          input: { input: { messages: [{ role: "user", content: "2+3?" }] }, ...input },
        })
        return t.json.task.id as string
      },
      done: async (taskId: string) => {
        await until(
          async () => ["succeeded", "failed", "cancelled"].includes((await get(taskId)).state),
          15_000,
        )
        return get(taskId)
      },
      usage: async () =>
        (await sql`SELECT * FROM usage_record WHERE project_id = ${id} ORDER BY recorded_at`) as Record<
          string,
          any
        >[],
      reservations: async () =>
        (await sql`SELECT * FROM reservation WHERE project_id = ${id} ORDER BY created_at`) as Record<
          string,
          any
        >[],
    }
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    saver = PostgresSaver.fromConnString(DB_URL!, { schema: "langgraph_adapter_test" })
    await saver.setup()
    server = startServer({
      sql,
      host: "127.0.0.1",
      port: 0,
      hub: { heartbeatMs: 100, leaseTtlMs: 3000, sweepMs: 100 },
    })
    base = `http://127.0.0.1:${server.port}`
  })

  afterAll(async () => {
    await server?.[Symbol.asyncDispose]()
    await saver?.end()
    await sql?.close()
    console.log = realLog
  })

  test("runs an agent loop as a task, reserving budget and reporting each model call", async () => {
    const s = await setup(twoStep)
    await using _ = s.worker
    const task = await s.done(await s.run())
    expect(task.state).toBe("succeeded")
    expect(task.result).toMatchObject({ resumed: false, modelCalls: 2, tokens: 360 })
    expect(task.result.output.messages.at(-1).kwargs.content).toBe("5")

    const rows = await s.usage()
    expect(rows).toHaveLength(2)
    // 120 input tokens of which 20 came from cache: kept apart, not counted twice.
    expect(rows[0]).toMatchObject({
      provider_id: "acme",
      model_id: "acme-large",
      runtime: "langgraph",
      task_id: task.id,
      source: "provider_reported",
      cache_read_tokens: "20",
      output_tokens: "30",
    })
    expect(Number(rows[0]!["input_tokens"])).toBe(100)
    const [r] = await s.reservations()
    expect(r).toMatchObject({ state: "settled", task_id: task.id })
    expect(Number(r!["max_tokens"])).toBe(10_000)
    expect(rows.every((u) => u["reservation_id"] === r!["id"])).toBe(true)

    const events = await call("GET", `/v1/projects/${s.id}/events?limit=500`, s.owner.token)
    const types = events.json.events.map((e: any) => e.envelope.type)
    expect(types).toContain("warren.reservation.granted")
    expect(types).toContain("warren.reservation.settled")
    expect(types.filter((t: string) => t === "warren.usage.recorded")).toHaveLength(2)
  })

  test("after a failed attempt, the next one continues from the checkpoint", async () => {
    let failOnce = true
    const tool = async ({ a, b }: any) => {
      if (failOnce) {
        failOnce = false
        throw new Error("tool host went away")
      }
      return String(a + b)
    }
    const s = await setup(twoStep, tool)
    await using _ = s.worker
    const task = await s.done(await s.run())
    expect(task.state).toBe("succeeded")
    expect(task.attempt).toBe(2)
    expect(task.result).toMatchObject({ resumed: true, modelCalls: 1 })
    // The first model call was not paid for twice.
    expect(s.model.calls).toBe(2)
    expect(await s.usage()).toHaveLength(2)
    const reservations = await s.reservations()
    expect(reservations.map((r) => r["state"])).toEqual(["settled", "settled"])
  })

  test("a redelivered task whose workflow already finished calls no model", async () => {
    const s = await setup(twoStep)
    await using _ = s.worker
    const task = await s.done(await s.run())
    const again = await s.handler({
      task: { id: task.id, projectId: s.id, kind: "agent", input: task.input, correlationId: "x" },
      attempt: 2,
      signal: new AbortController().signal,
      // Never used: a finished workflow makes no call to Warren.
      credential: Redacted.make("wrn_unused"),
      progress: () => {},
    })
    expect(again).toMatchObject({ alreadyFinished: true, modelCalls: 0 })
    expect(s.model.calls).toBe(2)
    expect(await s.reservations()).toHaveLength(1)
  })

  test("cancelling the task stops the model call and returns the reservation", async () => {
    let started = false
    const s = await setup((_n, signal) => {
      started = true
      return new Promise<AIMessage>((_, reject) =>
        signal?.addEventListener("abort", () => reject(new Error("aborted"))),
      )
    })
    await using _ = s.worker
    const taskId = await s.run()
    await until(() => started)
    await call("POST", `/v1/projects/${s.id}/tasks/${taskId}/cancel`, s.owner.token)
    expect((await s.done(taskId)).state).toBe("cancelled")
    await until(async () => (await s.reservations())[0]?.["state"] === "settled")
    expect(s.model.calls).toBe(1)
  })

  test("a run that passes its token limit is stopped and not retried", async () => {
    const s = await setup((n) => (n === 1 ? toolCall(usage(400, 200)) : answer()))
    await using _ = s.worker
    const task = await s.done(await s.run({ limits: { maxTokens: 500 } }))
    expect(task.state).toBe("failed")
    expect(task.attempt).toBe(1)
    expect(task.error).toContain("token limit reached (600 of 500)")
    expect(s.model.calls).toBe(1)
    // The overspend is on the record.
    expect(await s.usage()).toHaveLength(1)
    expect((await s.reservations())[0]).toMatchObject({ state: "settled" })
  })

  test("the model call limit stops a loop", async () => {
    const s = await setup(() => toolCall())
    await using _ = s.worker
    const task = await s.done(await s.run({ limits: { maxModelCalls: 3 } }))
    expect(task.state).toBe("failed")
    expect(task.error).toContain("model call limit reached (3)")
    expect(s.model.calls).toBe(3)
  })

  test("the step limit stops a loop", async () => {
    const s = await setup(() => toolCall(usage(1, 1)))
    await using _ = s.worker
    const task = await s.done(await s.run({ limits: { maxSteps: 4, maxModelCalls: 5 } }))
    expect(task.state).toBe("failed")
    expect(task.error).toContain("step limit reached (4)")
  })

  test("a task cannot raise its own limits", async () => {
    const s = await setup(twoStep)
    await using _ = s.worker
    await s.done(await s.run({ limits: { maxTokens: 999_999_999, maxModelCalls: 999 } }))
    expect(Number((await s.reservations())[0]!["max_tokens"])).toBe(10_000)
  })

  test("when the budget refuses, no model is called", async () => {
    const s = await setup(twoStep)
    await using _ = s.worker
    await call("PUT", `/v1/projects/${s.id}/budgets/${Bun.randomUUIDv7()}`, s.owner.token, {
      scope: "project",
      window: "total",
      metric: "tokens",
      hardLimit: 50,
    })
    const task = await s.done(await s.run())
    expect(task.state).toBe("failed")
    expect(task.attempt).toBe(1)
    expect(task.error).toContain("budget does not allow this run")
    expect(s.model.calls).toBe(0)
  })

  test("a task budget spent during the run stops it through Warren", async () => {
    let budgetSet = false
    const s = await setup(async () => {
      await until(() => budgetSet)
      return toolCall(usage(300, 0))
    })
    await using _ = s.worker
    const taskId = await s.run()
    // Set after the run reserved, so it is recorded usage that reaches the limit.
    await until(async () => (await s.reservations()).length === 1)
    await call("PUT", `/v1/projects/${s.id}/budgets/${Bun.randomUUIDv7()}`, s.owner.token, {
      scope: "task",
      scopeRef: taskId,
      window: "total",
      metric: "tokens",
      hardLimit: 600,
    })
    budgetSet = true
    const task = await s.done(taskId)
    expect(task.state).toBe("cancelled")
    expect(s.model.calls).toBeGreaterThanOrEqual(2)
    expect(s.model.calls).toBeLessThanOrEqual(3)
    const events = await call("GET", `/v1/projects/${s.id}/events?limit=500`, s.owner.token)
    const request = events.json.events.find(
      (e: any) => e.envelope.type === "warren.task.cancel_requested",
    )
    expect(request.envelope.payload).toMatchObject({ reason: "task_budget_exhausted" })
  })

  describe("pacing", () => {
    const limit = (body: Record<string, unknown>) =>
      call("PUT", "/v1/governor/providers/acme/limits/*", admin, {
        confidence: "manual_estimate",
        sourceNote: "test",
        ...body,
      })
    const capacity = async () =>
      (await call("GET", "/v1/governor/providers/acme/limits", admin)).json.limits[0]

    test("asks before each model call and reports the real size afterwards", async () => {
      await call("PUT", "/v1/governor/providers/acme", admin, { name: "Acme" })
      await limit({ requestsPerMinute: 1000, inputTokensPerMinute: 1_000_000 })
      const s = await setup(twoStep, undefined, { priority: "normal" })
      await using _ = s.worker
      const task = await s.done(await s.run())
      expect(task.state).toBe("succeeded")
      expect(task.result.pacedMs).toBe(0)
      const c = await capacity()
      // 120 + 200 input tokens as the model reported them, not the adapter's guess.
      expect(c).toMatchObject({ requests: 2, inFlight: 0, inputTokens: 320, outputTokens: 40 })
    })

    test("waits when Warren says the provider is cooling down, then goes on", async () => {
      await sql`DELETE FROM admission`
      await limit({ requestsPerMinute: 1000 })
      await sql`UPDATE provider_limit SET cooldown_until = now() + interval '1200 milliseconds' WHERE provider_id = 'acme'`
      const s = await setup(twoStep, undefined, { priority: "normal" })
      await using _ = s.worker
      const t0 = Date.now()
      const task = await s.done(await s.run())
      expect(task.state).toBe("succeeded")
      expect(Date.now() - t0).toBeGreaterThanOrEqual(1100)
      expect(task.result.pacedMs).toBeGreaterThan(0)
      const events = await call("GET", `/v1/projects/${s.id}/events?limit=500`, s.owner.token)
      const waiting = events.json.events.filter((e: any) =>
        String(e.envelope.payload?.message ?? "").startsWith("waiting"),
      )
      expect(waiting.length).toBeGreaterThan(0)
    })

    test("a 429 from the model closes the gate for other callers", async () => {
      await sql`DELETE FROM admission`
      await limit({ requestsPerMinute: 1000 })
      await sql`UPDATE provider_limit SET cooldown_until = NULL WHERE provider_id = 'acme'`
      const s = await setup(
        () => {
          throw Object.assign(new Error("rate limited"), {
            status: 429,
            headers: { "retry-after": "30" },
          })
        },
        undefined,
        { priority: "normal" },
      )
      await using _ = s.worker
      const taskId = await s.run()
      await until(async () => (await capacity()).cooldownUntil !== null)
      const left = new Date((await capacity()).cooldownUntil).getTime() - Date.now()
      expect(left).toBeGreaterThan(25_000)
      expect(left).toBeLessThanOrEqual(30_000)
      expect(s.model.calls).toBe(1)
      await call("POST", `/v1/projects/${s.id}/tasks/${taskId}/cancel`, s.owner.token)
      expect((await s.done(taskId)).state).toBe("cancelled")
      await sql`UPDATE provider_limit SET cooldown_until = NULL WHERE provider_id = 'acme'`
    })
  })

  test("a model that reports no usage is counted as a gap, not guessed", async () => {
    const s = await setup((n) =>
      n === 1
        ? new AIMessage({
            content: "",
            tool_calls: [{ id: "c1", name: "add", args: { a: 1, b: 1 } }],
          })
        : new AIMessage("2"),
    )
    await using _ = s.worker
    const task = await s.done(await s.run())
    expect(task.state).toBe("succeeded")
    expect(task.result).toMatchObject({ modelCalls: 2, modelCallsWithoutUsage: 2, tokens: 0 })
    expect(await s.usage()).toHaveLength(0)
  })
})
