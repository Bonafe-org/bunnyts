/**
 * @bunnyts/langchain — LangChain agents and LangGraph graphs behind BunnyTS routes.
 *
 * `agentRoutes()` serves any runnable with a JSON route and a streaming one, stops the model
 * when the client leaves or time runs out, and reports what the run used. `tokenBudget()`
 * limits spending per user, agent, or workflow. `routeTools()` gives an agent the app's own
 * routes as tools. Models, retries, fallbacks, memory, and tool calling stay LangChain's.
 */

export { memoryBudget, priceTable, tokenBudget } from "./budget.ts"
export type {
  BudgetState,
  BudgetStore,
  MemoryBudgetOptions,
  ModelPrice,
  TokenBudget,
  TokenBudgetConfig,
} from "./budget.ts"
export { agentRoutes } from "./routes.ts"
export type {
  AgentRoutes,
  AgentRoutesOptions,
  RunArgs,
  RunConfig,
  RunSummary,
  RunnableLike,
  StreamMode,
} from "./routes.ts"
export { routeTools, runWithRequest } from "./tools.ts"
export type { RouteToolsOptions } from "./tools.ts"
export { trackUsage } from "./usage.ts"
export type {
  SpanLike,
  TracerLike,
  TrackUsageOptions,
  Usage,
  UsageCallbacks,
  UsageTotals,
  UsageTracker,
} from "./usage.ts"
export { toWire } from "./wire.ts"
export type { WireMessage } from "./wire.ts"
