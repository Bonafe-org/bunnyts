/** Budgets: refusing when spent, charging once with real usage, and the stores. */

import { afterAll, describe, expect, setSystemTime, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Bunny, type BunnyPlugin } from "@bunnyts/core"
import * as z from "zod"
import { sqliteBudget } from "../budget-sqlite.ts"
import {
  type BudgetStore,
  type RunnableLike,
  type UsageTotals,
  agentRoutes,
  memoryBudget,
  priceTable,
  tokenBudget,
  trackUsage,
} from "../index.ts"

const Body = z.object({ question: z.string() })
const HOUR = 60 * 60 * 1000

/** Reports `tokens` through the run's callbacks, as a chat model would. */
function spends(tokens: number, model = "model-a", delayMs = 0): RunnableLike {
  const report = async (config?: Record<string, unknown>) => {
    const [handler] = config?.callbacks as ReturnType<typeof trackUsage>["callbacks"]
    handler.handleChatModelStart({}, [], "run-1", undefined, {}, [], { ls_model_name: model })
    if (delayMs > 0) await Bun.sleep(delayMs)
    handler.handleLLMEnd(
      {
        generations: [
          [{ message: { usage_metadata: { input_tokens: tokens - 2, output_tokens: 2 } } }],
        ],
      },
      "run-1",
    )
  }
  return {
    async invoke(_input, config) {
      await report(config)
      return { ok: true }
    },
    async stream(_input, config) {
      return (async function* () {
        await report(config)
        yield ["updates", { ok: true }]
      })()
    },
  }
}

/** Puts the caller's name on `ctx`, as auth would. */
const asUser: BunnyPlugin = {
  name: "test-user",
  request: {
    before({ req, ctx }) {
      ;(ctx as { user?: string }).user = req.headers.get("x-user") ?? "anon"
    },
  },
}
const userKey = ({ ctx }: { ctx: object }) => `user:${(ctx as { user: string }).user}`

const post = (
  app: { fetch(req: Request): Response | Promise<Response> },
  path: string,
  user = "ada",
) =>
  app.fetch(
    new Request(`http://local${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-user": user },
      body: JSON.stringify({ question: "?" }),
    }),
  )

describe("tokenBudget", () => {
  test("the run that crosses the limit completes, and the next is refused on both routes", async () => {
    const store = memoryBudget()
    const budget = tokenBudget({ limit: 40, windowMs: HOUR, key: userKey, store })
    const app = new Bunny()
      .use(asUser)
      .router({ chat: agentRoutes("/chat", spends(42), { body: Body, budget }) })
      .build()

    expect((await post(app, "/chat")).status).toBe(200)
    expect(store.add("user:ada", 0, HOUR)).toMatchObject({ used: 42 })

    for (const path of ["/chat", "/chat/stream"]) {
      const refused = await post(app, path)
      expect(refused.status).toBe(429)
      const body = (await refused.json()) as {
        error: { code: string; details: { retryAfter: number } }
      }
      expect(body.error.code).toBe("budget_exceeded")
      expect(body.error.details.retryAfter).toBeGreaterThan(3590)
    }
    // A refused run costs nothing, and another user has their own budget.
    expect(store.add("user:ada", 0, HOUR)).toMatchObject({ used: 42 })
    expect((await post(app, "/chat", "bob")).status).toBe(200)
  })

  test("a streamed run is charged once, when it ends", async () => {
    const store = memoryBudget()
    const budget = tokenBudget({ limit: 1000, windowMs: HOUR, key: userKey, store })
    const app = new Bunny()
      .use(asUser)
      .router({ chat: agentRoutes("/chat", spends(42), { body: Body, budget }) })
      .build()
    const res = await post(app, "/chat/stream")
    expect(store.add("user:ada", 0, HOUR)).toMatchObject({ used: 0 })
    expect(await res.text()).toContain("event: end")
    expect(store.add("user:ada", 0, HOUR)).toMatchObject({ used: 42 })
  })

  test("a failed run is still charged for what it used", async () => {
    const failing: RunnableLike = {
      async invoke(input, config) {
        await spends(42).invoke(input, config)
        throw new Error("tool crashed")
      },
      stream: () => Promise.reject(new Error("unused")),
    }
    const store = memoryBudget()
    const budget = tokenBudget({ limit: 1000, windowMs: HOUR, key: userKey, store })
    const app = new Bunny()
      .use(asUser)
      .router({ chat: agentRoutes("/chat", failing, { body: Body, budget }) })
      .build()
    expect((await post(app, "/chat")).status).toBe(500)
    expect(store.add("user:ada", 0, HOUR)).toMatchObject({ used: 42 })
  })

  test("`reserve` keeps runs that start together from passing the check together", async () => {
    const run = async (reserve: number) => {
      const store = memoryBudget()
      const budget = tokenBudget({ limit: 40, windowMs: HOUR, key: userKey, store, reserve })
      const app = new Bunny()
        .use(asUser)
        .router({ chat: agentRoutes("/chat", spends(30, "model-a", 30), { body: Body, budget }) })
        .build()
      const statuses = await Promise.all(
        [1, 2, 3].map(async () => (await post(app, "/chat")).status),
      )
      return { statuses: statuses.sort(), used: (await store.add("user:ada", 0, HOUR)).used }
    }
    expect(await run(0)).toEqual({ statuses: [200, 200, 200], used: 90 })
    // The reserve is replaced by the real cost: 30 + 30, not 30 + 30 + reserves.
    expect(await run(20)).toEqual({ statuses: [200, 200, 429], used: 60 })
  })

  test("several budgets apply together", async () => {
    const perUser = tokenBudget({ limit: 1000, windowMs: HOUR, key: userKey })
    const perAgent = tokenBudget({ limit: 50, windowMs: HOUR, key: () => "agent:chat" })
    const app = new Bunny()
      .use(asUser)
      .router({
        chat: agentRoutes("/chat", spends(42), { body: Body, budget: [perUser, perAgent] }),
      })
      .build()
    expect((await post(app, "/chat", "ada")).status).toBe(200)
    expect((await post(app, "/chat", "bob")).status).toBe(200)
    expect((await post(app, "/chat", "cy")).status).toBe(429)
  })

  test("refuses a configuration that would not limit anything", async () => {
    const key = () => "k"
    expect(() => tokenBudget({ limit: 0, windowMs: HOUR, key })).toThrow("limit")
    expect(() => tokenBudget({ limit: 10, windowMs: Number.NaN, key })).toThrow("windowMs")
    expect(() => tokenBudget({ limit: 10, windowMs: HOUR, key, reserve: -1 })).toThrow("reserve")
    const empty = tokenBudget({ limit: 10, windowMs: HOUR, key: () => "" })
    await expect(empty.begin({ req: new Request("http://x"), ctx: {} })).rejects.toThrow("empty")
  })
})

describe("priceTable", () => {
  const totals = (byModel: UsageTotals["byModel"]): UsageTotals => ({
    byModel,
    total: { inputTokens: 0, outputTokens: 0, totalTokens: 0, cacheReadTokens: 0 },
    calls: 1,
    callsWithoutUsage: 0,
  })
  const cost = priceTable({
    cheap: { input: 1, output: 2 },
    dear: { input: 10, output: 30, cacheRead: 1 },
  })

  test("charges input, cached input, and output at their own prices", () => {
    const used = { inputTokens: 1_000_000, outputTokens: 500_000, totalTokens: 1_500_000 }
    expect(cost(totals({ cheap: { ...used, cacheReadTokens: 0 } }))).toBe(2)
    // 600k at 10, 400k cached at 1, 500k out at 30.
    expect(cost(totals({ dear: { ...used, cacheReadTokens: 400_000 } }))).toBeCloseTo(21.4)
  })

  test("a model that isn't listed is charged at the highest prices", () => {
    const used = {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      totalTokens: 2_000_000,
      cacheReadTokens: 0,
    }
    expect(cost(totals({ "new-model": used }))).toBe(40)
    expect(cost(totals({ constructor: used }))).toBe(40)
    expect(() => priceTable({})).toThrow("no prices")
  })

  test("a budget can be in money", async () => {
    const store = memoryBudget()
    const budget = tokenBudget({ limit: 0.05, windowMs: HOUR, key: userKey, store, cost })
    const app = new Bunny()
      .use(asUser)
      .router({ chat: agentRoutes("/chat", spends(2002, "dear"), { body: Body, budget }) })
      .build()
    expect((await post(app, "/chat")).status).toBe(200)
    // 2000 in at 10 and 2 out at 30, per million.
    expect((await store.add("user:ada", 0, HOUR)).used).toBeCloseTo(0.02006)
  })
})

describe("stores", () => {
  let dir = ""
  afterAll(async () => {
    setSystemTime()
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  const behaves = async (store: BudgetStore) => {
    setSystemTime(new Date("2026-01-01T00:00:00Z"))
    expect(await store.add("k", 10, 1000)).toMatchObject({ used: 10 })
    expect(await store.add("k", 5, 1000)).toMatchObject({ used: 15 })
    expect((await store.add("k", -100, 1000)).used).toBe(0)
    expect(await store.add("other", 0, 1000)).toMatchObject({ used: 0 })
    await store.add("k", 7, 1000)
    const { resetAt } = await store.add("k", 0, 1000)
    expect(resetAt).toBe(Date.parse("2026-01-01T00:00:01Z"))
    // A new window starts from zero, with a new end.
    setSystemTime(new Date("2026-01-01T00:00:02Z"))
    expect(await store.add("k", 3, 1000)).toEqual({
      used: 3,
      resetAt: Date.parse("2026-01-01T00:00:03Z"),
    })
    setSystemTime()
  }

  test("memoryBudget", async () => {
    await behaves(memoryBudget())
    const small = memoryBudget({ maxEntries: 2 })
    for (const key of ["a", "b", "c"]) small.add(key, 1, HOUR)
    // The oldest window made room, so it reads as new.
    expect(small.add("a", 0, HOUR)).toMatchObject({ used: 0 })
    expect(small.add("c", 0, HOUR)).toMatchObject({ used: 1 })
  })

  test("sqliteBudget, across a restart", async () => {
    dir = await mkdtemp(join(tmpdir(), "bunny-budget-"))
    const path = join(dir, "nested", "budget.sqlite")
    {
      using store = sqliteBudget({ path })
      await behaves(store)
      store.add("kept", 12.5, HOUR)
    }
    using reopened = sqliteBudget({ path })
    expect(reopened.add("kept", 0, HOUR)).toMatchObject({ used: 12.5 })
  })
})
