# @bunnyts/langgraph

Serve a [LangGraph](https://docs.langchain.com/oss/javascript/langgraph/overview) graph with one thread per user conversation: run it, stream it, read its state, answer an interrupt, and delete it. Threads can be kept in a SQLite file.

## Install

```bash
bunx bunny add langgraph
bun add @langchain/langgraph @langchain/langgraph-checkpoint-sqlite
```

## Usage

```ts
import { Bunny } from "@bunnyts/core"
import { graphRoutes } from "@bunnyts/langgraph"
import { bunSqliteSaver } from "@bunnyts/langgraph/sqlite"
import { createAgent } from "langchain"
import * as z from "zod"

const agent = createAgent({
  model: "anthropic:claude-sonnet-5-6",
  tools: [],
  checkpointer: bunSqliteSaver(),
})

export default new Bunny().router({
  support: graphRoutes("/support", agent, {
    owner: ({ ctx }) => ctx.auth?.current?.user.id ?? "",
    input: z.object({ message: z.string().max(4_000) }),
    toInput: ({ body }) => ({ messages: [{ role: "user", content: body.input.message }] }),
  }),
})
```

See the [documentation](https://bunnyts.bonafe.org/docs/packages/langgraph) for the routes and for interrupts.

## License

MIT
