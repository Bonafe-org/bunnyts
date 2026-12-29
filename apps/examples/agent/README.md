# Agent example

A support agent built with LangChain and served by BunnyTS.

- `GET /orders/:id` is an API route and, through `meta.mcp`, a tool of the agent. The tool acts as the caller, so one user's agent can't read another's order.
- `refund_order` stops for approval before it does anything.
- Threads are kept in SQLite and belong to the user who started them.
- Each user has a token budget per minute.

It runs with a scripted model in [`src/model.ts`](src/model.ts), so it needs no API key. To use a real one, pass a model from LangChain's `initChatModel()` to `buildApp()`.

[`test/live.test.ts`](test/live.test.ts) runs the example against a real model on a local [Ollama](https://ollama.com) server: the tool call, the stream, the refund's approval, the budget, and that a client who leaves aborts the request to the model. It's skipped unless you name a model, and it passed with `qwen3:4b-instruct`:

```bash
AGENT_LIVE_OLLAMA_MODEL=qwen3:4b-instruct bun test test/live.test.ts
```

[`test/langfuse.test.ts`](test/langfuse.test.ts) sends the traces of a run with that model to a [Langfuse](https://langfuse.com) server you host, in two ways: the routes' `tracer` over OTLP, which sends each model call's name and token counts and no prompt, and Langfuse's LangChain handler in `config`, which sends the prompts too. It's skipped unless you set all four, and it passed against Langfuse 4 in Docker Compose:

```bash
AGENT_LIVE_OLLAMA_MODEL=qwen3:4b-instruct \
LANGFUSE_BASE_URL=http://localhost:3000 \
LANGFUSE_PUBLIC_KEY=pk-lf-... LANGFUSE_SECRET_KEY=sk-lf-... \
bun test test/langfuse.test.ts
```

The bearer token is the user's name, which anyone can send. Use real auth in an app.

```bash
bun run dev
```

```bash
# Ask about an order
curl -N localhost:3000/support/threads/t1/runs/stream \
  -H 'authorization: Bearer ada' -H 'content-type: application/json' \
  -d '{"input":{"message":"Where is order A-1001?"}}'

# Ask for a refund: the run stops and waits
curl localhost:3000/support/threads/t2/runs \
  -H 'authorization: Bearer ada' -H 'content-type: application/json' \
  -d '{"input":{"message":"Please refund order A-1001"}}'
curl localhost:3000/support/threads/t2/state -H 'authorization: Bearer ada'

# Approve it
curl localhost:3000/support/threads/t2/runs \
  -H 'authorization: Bearer ada' -H 'content-type: application/json' \
  -d '{"resume":{"approved":true}}'
```

```bash
bun test
```
