# @bunnyts/langchain

Serve a [LangChain](https://docs.langchain.com/oss/javascript/langchain/overview) agent, graph, or chain as BunnyTS routes: one that answers with JSON and one that streams. The model stops when the client leaves or time runs out, and each run reports the tokens it used.

Models, retries, fallbacks, memory, and tool calling stay LangChain's. This adds the HTTP side.

## Install

```bash
bunx bunny add langchain
bun add langchain @langchain/core
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { agentRoutes, tokenBudget } from "@bunnyts/langchain"
import { createAgent } from "langchain"
import * as z from "zod"

const agent = createAgent({ model: "anthropic:claude-sonnet-5-6", tools: [] })

export default new Bunny().router({
  chat: agentRoutes("/chat", agent, {
    body: z.object({ message: z.string().max(4_000) }),
    input: ({ body }) => ({ messages: [{ role: "user", content: body.message }] }),
    budget: tokenBudget({
      limit: 200_000,
      windowMs: 24 * 60 * 60 * 1000,
      key: ({ ctx }) => ctx.auth?.current?.user.id ?? "",
    }),
  }),
})
```

`POST /chat` answers with the result. `POST /chat/stream` sends it as server-sent events.

See the [documentation](https://bunnyts.bonafe.org/docs/packages/langchain) for budgets, route tools, and the stream format.

## License

MIT
