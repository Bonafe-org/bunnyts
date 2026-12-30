/** A spending limit per key and window, counted in tokens or in money, settled with what a run used. */

import { BunnyError } from "@bunnyts/core"
import type { AppContext } from "@bunnyts/core"
import type { Usage, UsageTotals } from "./usage.ts"

export interface BudgetState {
  /** What the key has spent in the current window. */
  readonly used: number
  /** When the window ends, in milliseconds since the epoch. */
  readonly resetAt: number
}

export interface BudgetStore {
  /**
   * Adds `amount` to what `key` has spent in its window, starting a window of `windowMs` if
   * none is open, and returns the result. `amount` is negative for a refund and `0` to read.
   * The total never goes below zero.
   */
  add(key: string, amount: number, windowMs: number): BudgetState | Promise<BudgetState>
}

export interface TokenBudgetConfig {
  /** The most a key may spend per window, in the unit `cost` returns (tokens by default). */
  readonly limit: number
  /** Window length in milliseconds. */
  readonly windowMs: number
  /**
   * Whose budget it is: a user, an agent, a workflow, or a combination. Take it from `ctx`,
   * which auth filled in, and not from anything the client sends.
   */
  readonly key: (args: { readonly req: Request; readonly ctx: AppContext }) => string
  /** Default: `memoryBudget()`, which one process keeps. Use `@bunnyts/langchain/sqlite` to survive a restart. */
  readonly store?: BudgetStore
  /** What a run cost. Default: its total tokens. `priceTable()` turns tokens into money. */
  readonly cost?: (usage: UsageTotals) => number
  /**
   * Held while a run is in flight and replaced by its real cost at the end. Without it,
   * runs that start together can each pass the check and together exceed the limit. Default: `0`.
   */
  readonly reserve?: number
}

export interface TokenBudget {
  /**
   * Refuses with `429 budget_exceeded` when the key has nothing left. Otherwise returns the
   * function to call once, with what the run used.
   */
  begin(args: {
    readonly req: Request
    readonly ctx: AppContext
  }): Promise<(usage: UsageTotals) => Promise<void>>
}

function positive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new TypeError(`tokenBudget: \`${name}\` must be a positive number (got ${value}).`)
  }
}

/**
 * A budget for model usage:
 *
 * ```ts
 * const budget = tokenBudget({
 *   limit: 200_000,
 *   windowMs: 24 * 60 * 60 * 1000,
 *   key: ({ ctx }) => `user:${ctx.user.id}`,
 * })
 * agentRoutes("/chat", agent, { body, budget })
 * ```
 *
 * A run is charged after it ends, with what its models reported, so the run that crosses the
 * limit completes and the next one is refused.
 */
export function tokenBudget(config: TokenBudgetConfig): TokenBudget {
  const { limit, windowMs, key, reserve = 0 } = config
  positive("limit", limit)
  positive("windowMs", windowMs)
  if (!Number.isFinite(reserve) || reserve < 0) {
    throw new TypeError(`tokenBudget: \`reserve\` must be zero or more (got ${reserve}).`)
  }
  const store = config.store ?? memoryBudget()
  const cost = config.cost ?? ((usage: UsageTotals) => usage.total.totalTokens)

  return {
    async begin(args) {
      const owner = key(args)
      if (typeof owner !== "string" || owner === "") {
        // An empty key would put every caller in one budget.
        throw new TypeError("tokenBudget: `key` returned an empty value.")
      }
      const state = await store.add(owner, reserve, windowMs)
      if (state.used - reserve >= limit) {
        if (reserve > 0) await store.add(owner, -reserve, windowMs)
        const retryAfter = Math.max(1, Math.ceil((state.resetAt - Date.now()) / 1000))
        throw new BunnyError({
          status: 429,
          code: "budget_exceeded",
          message: "The usage budget for this period is spent.",
          fix: `Try again in ${retryAfter} seconds.`,
          details: { retryAfter },
        })
      }
      let settled = false
      return async (usage) => {
        if (settled) return
        settled = true
        const spent = cost(usage)
        await store.add(
          owner,
          (Number.isFinite(spent) && spent > 0 ? spent : 0) - reserve,
          windowMs,
        )
      }
    },
  }
}

export interface MemoryBudgetOptions {
  /** Keys kept before the ones closest to expiry are dropped. Default: `100_000`. */
  readonly maxEntries?: number
}

/** Keeps budgets in this process. They are lost on restart and not shared between servers. */
export function memoryBudget(options: MemoryBudgetOptions = {}): BudgetStore {
  const maxEntries = options.maxEntries ?? 100_000
  const entries = new Map<string, { used: number; resetAt: number }>()

  const makeRoom = (now: number): void => {
    for (const [key, entry] of entries) if (entry.resetAt <= now) entries.delete(key)
    // A Map iterates in insertion order, so these are the oldest windows.
    for (const key of entries.keys()) {
      if (entries.size < maxEntries) break
      entries.delete(key)
    }
  }

  return {
    add(key, amount, windowMs) {
      const now = Date.now()
      let entry = entries.get(key)
      if (entry === undefined || entry.resetAt <= now) {
        if (entry === undefined && entries.size >= maxEntries) makeRoom(now)
        entry = { used: 0, resetAt: now + windowMs }
        entries.set(key, entry)
      }
      entry.used = Math.max(0, entry.used + amount)
      return { used: entry.used, resetAt: entry.resetAt }
    },
  }
}

/** What a model charges per million tokens, in whatever currency you account in. */
export interface ModelPrice {
  readonly input: number
  readonly output: number
  /** For input tokens read from the provider's cache. Default: the `input` price. */
  readonly cacheRead?: number
}

/**
 * A `cost` function from your own prices, keyed by the model names in `UsageTotals.byModel`:
 *
 * ```ts
 * tokenBudget({ limit: 5, cost: priceTable({ "some-model": { input: 3, output: 15 } }), ... })
 * ```
 *
 * No prices ship with this package, because they change and differ by contract. A model that
 * isn't in the table is charged at the highest prices in it, so an unlisted model can't spend
 * for free. The result is an estimate from reported tokens, not the provider's invoice.
 */
export function priceTable(
  prices: Readonly<Record<string, ModelPrice>>,
): (usage: UsageTotals) => number {
  const listed = Object.values(prices)
  if (listed.length === 0) throw new TypeError("priceTable: no prices given.")
  const highest: ModelPrice = {
    input: Math.max(...listed.map((price) => price.input)),
    output: Math.max(...listed.map((price) => price.output)),
  }
  const charge = (usage: Usage, price: ModelPrice): number => {
    const cached = Math.min(usage.cacheReadTokens, usage.inputTokens)
    return (
      ((usage.inputTokens - cached) * price.input +
        cached * (price.cacheRead ?? price.input) +
        usage.outputTokens * price.output) /
      1_000_000
    )
  }
  return (usage) =>
    Object.entries(usage.byModel).reduce(
      (sum, [model, used]) =>
        sum + charge(used, Object.hasOwn(prices, model) ? prices[model]! : highest),
      0,
    )
}
