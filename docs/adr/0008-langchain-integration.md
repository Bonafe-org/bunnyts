# ADR 0008 — How BunnyTS works with LangChain, LangGraph, and LangSmith

- **Status**: Accepted. Implemented. Tested with fake models, and once by hand with a local model
  (Ollama, `qwen3:4b-instruct`), with its traces read back from a self-hosted Langfuse; no hosted
  provider or LangSmith run
- **Date**: 2026-12-28
- **Supersedes**: n/a

## Context

People who build agents in TypeScript mostly use LangChain and LangGraph. Those
libraries build and run the agent, and leave serving it over HTTP to the
application: who may call it, what input it accepts, how a stream reaches a
browser, what happens when the client leaves, how much a user may spend, and
whose conversation a thread is. Those are an API framework's concerns.

Checked before deciding (versions `langchain` 1.6.14, `@langchain/core` 1.5.7,
`@langchain/langgraph` 1.8.2, `langsmith` 0.16.2, on Bun 1.5.0):

- LangChain has no encoder from `.stream()` to server-sent events.
- `@langchain/langgraph-api`'s embeddable server is marked experimental and is
  built on Hono.
- LangChain JS has no rate limiter or spend limit. LangSmith computes cost after
  the fact.
- `SqliteSaver` uses `better-sqlite3`, which fails to load in Bun
  (`ERR_DLOPEN_FAILED`). The same class works over `bun:sqlite` through a small
  adapter, including across processes.
- An `AbortSignal` in `RunnableConfig` stops a fake model's stream in about
  120 ms. Core's `.timeout()` answers the client but does not stop the handler.

## Alternatives

1. **Document a recipe only.** Every app rewrites the stream encoding,
   cancellation, and thread ownership, and those are where the mistakes are.
2. **A BunnyTS agent framework.** Duplicates LangChain and would lag behind it.
3. **Embed LangGraph's server.** Experimental, a second router inside the app,
   and it bypasses BunnyTS's validation and auth.
4. **Thin optional components** that serve what LangChain builds.

## Decision

Alternative 4, as three components that core never imports:

- `@bunnyts/langchain`: `agentRoutes()` (JSON and SSE routes for any runnable,
  with the run's `signal` tied to the request and a timeout), `tokenBudget()`
  with memory and SQLite stores, `trackUsage()` (token counts and optional
  OpenTelemetry spans without message content), and `routeTools()` (routes with
  `meta.mcp` as tools, called as the request's user).
- `@bunnyts/langgraph`: `graphRoutes()` (threads stored under owner and id
  together, `owner` required, resume only with a schema) and `bunSqliteSaver()`.
- `@bunnyts/langsmith`: tracing only where `runConfig()` is passed, masked by
  default, inbound trace headers never read, no environment variable read.

Rules that follow:

- Nothing LangChain already does is rebuilt: model choice, retries, fallbacks,
  summarization, call limits, caching, human-in-the-loop. The docs point to them.
- No prices are bundled. A budget is in tokens unless the app supplies prices.
- The stream format (`event: <streamMode>`, then `end` or `error`) is this
  project's. Compatibility with LangGraph's SDK is not claimed.
- Peer dependencies carry a caret range; tests pin exact versions.

## Consequences

- LangChain's minor releases can break these components. The pinned test
  versions say what was verified.
- A run is charged after it ends, so one run can exceed a budget. `reserve`
  narrows that; a hard cap per run is LangChain's `modelCallLimitMiddleware`.
- Cancellation depends on the model honouring `signal`.
- Budgets and SQLite threads are per server.

## Known debt

- The agent example has a test with a real model on a local Ollama server. It
  runs only when asked, not in CI. So does the test that sends that run's traces
  to a self-hosted Langfuse. No test calls a hosted provider or LangSmith itself.
- No shared budget store (Redis or Postgres) and no test with LangGraph's
  Postgres checkpointer.
- A dropped stream can't be resumed (`Last-Event-ID`).
- `@bunnyts/otel` has no public way to get the request's span, so model-call
  spans join the request's trace only when the app passes `parentContext`.
- Streaming to React Native runs only in the Expo example's self-test, as a
  plain SSE route. No agent stream has run on a phone.
- The website's integration logo strip has no entries for these three.
