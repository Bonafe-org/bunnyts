# @bunnyts/langsmith

Trace LangChain runs in [LangSmith](https://docs.langchain.com/langsmith/home). Nothing is sent unless you add it, and secrets are masked before anything leaves.

## Install

```bash
bunx bunny add langsmith
bun add langsmith @langchain/core
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { agentRoutes } from "@bunnyts/langchain"
import { langsmith } from "@bunnyts/langsmith"
import { createAgent } from "langchain"
import * as z from "zod"

const tracing = langsmith({ apiKey: process.env.LANGSMITH_API_KEY!, project: "support-bot" })
const agent = createAgent({ model: "anthropic:claude-sonnet-5-6", tools: [] })

export default new Bunny().use(tracing).router({
  chat: agentRoutes("/chat", agent, {
    body: z.object({ message: z.string() }),
    config: (args) => tracing.runConfig(args),
  }),
})
```

See the [documentation](https://bunnyts.bonafe.org/docs/packages/langsmith) for what is sent and how to send less.

## License

MIT
