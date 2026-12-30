/**
 * A support agent behind BunnyTS routes.
 *
 * - `GET /orders/:id` is an ordinary route. `meta.mcp` also makes it a tool of the agent,
 *   called as the signed-in user.
 * - `refund_order` stops and waits for a person to approve it.
 * - Each user has their own threads, kept in SQLite, and a token budget per minute.
 */

import { Bunny, BunnyError, type BunnyApp, ok, route } from "@bunnyts/core"
import { routeTools, tokenBudget } from "@bunnyts/langchain"
import { sqliteBudget } from "@bunnyts/langchain/sqlite"
import { graphRoutes } from "@bunnyts/langgraph"
import { bunSqliteSaver } from "@bunnyts/langgraph/sqlite"
import type { BaseChatModel } from "@langchain/core/language_models/chat_models"
import { interrupt } from "@langchain/langgraph"
import { createAgent, tool } from "langchain"
import * as z from "zod"

export interface AgentAppOptions {
  readonly model: BaseChatModel
  /** A folder for the two SQLite files. Default: memory, lost on restart. */
  readonly dataDir?: string
  /** Tokens each user may spend per minute. */
  readonly tokensPerMinute?: number
}

/**
 * Who is calling. A demo: the bearer token is the user's name, which anyone can send.
 * In a real app read `ctx.auth` from `@bunnyts/session`, `@bunnyts/auth-jwt`, or a provider.
 */
const user = ({ req }: { readonly req: Request }): string =>
  /^Bearer ([a-z]{1,32})$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? ""

const ORDERS: Readonly<Record<string, { owner: string; item: string; total: number }>> = {
  "A-1001": { owner: "ada", item: "Keyboard", total: 89 },
  "A-2002": { owner: "bob", item: "Monitor", total: 240 },
}

export function buildApp(options: AgentAppOptions): BunnyApp & { close(): void } {
  const { model, dataDir, tokensPerMinute = 20_000 } = options
  const refunded = new Set<string>()

  const orders = route
    .get("/orders/:id")
    .meta({ name: "orders_get", mcp: { description: "Read one of the user's orders by its id." } })
    .handle(({ req, params }) => {
      const order = ORDERS[params.id]
      // Someone else's order looks the same as one that doesn't exist.
      if (!order || order.owner !== user({ req })) {
        throw new BunnyError({ status: 404, code: "order_not_found", message: "No such order." })
      }
      return ok({
        id: params.id,
        item: order.item,
        total: order.total,
        refunded: refunded.has(params.id),
      })
    })

  // The agent's tools are the routes of this inner app, so a tool can do no more than
  // the user could by calling the API.
  const api = new Bunny().use(orders).build()

  const refund = tool(
    ({ order }: { order: string }) => {
      const answer = interrupt({ question: `Refund order ${order}?` }) as { approved: boolean }
      if (!answer.approved) return "The refund was not approved."
      refunded.add(order)
      return `Order ${order} was refunded.`
    },
    {
      name: "refund_order",
      description: "Refund an order. A person must approve it.",
      schema: z.object({ order: z.string() }),
    },
  )

  const file = (name: string) => (dataDir ? `${dataDir}/${name}` : ":memory:")
  const checkpointer = bunSqliteSaver({ path: file("threads.sqlite") })
  const budgetStore = sqliteBudget({ path: file("budget.sqlite") })
  const tools = [...routeTools(api), refund]
  const agent = createAgent({ model, tools, checkpointer })

  const app = new Bunny()
    .use(orders)
    .router({
      support: graphRoutes("/support", agent, {
        owner: user,
        input: z.object({ message: z.string().min(1).max(2_000) }),
        resume: z.object({ approved: z.boolean() }),
        toInput: ({ body }) => ({ messages: [{ role: "user", content: body.input.message }] }),
        budget: tokenBudget({
          limit: tokensPerMinute,
          windowMs: 60_000,
          key: user,
          store: budgetStore,
        }),
        timeoutMs: 60_000,
      }),
    })
    .build()

  return Object.assign(app, {
    close() {
      checkpointer.close()
      budgetStore.close()
    },
  })
}
