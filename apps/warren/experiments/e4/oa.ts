// Does @openai/agents run a tool loop on Bun with a local fake model (no network, no key)?
import { Agent, run, tool, setTracingDisabled, Usage } from "@openai/agents"
import { z } from "zod"
setTracingDisabled(true)
let calls = 0
const fake: any = {
  async getResponse() {
    calls++
    const usage = new Usage({ requests: 1, inputTokens: 10, outputTokens: 5, totalTokens: 15 })
    if (calls === 1)
      return {
        usage,
        output: [
          {
            type: "function_call",
            callId: "c1",
            name: "add",
            arguments: '{"a":2,"b":3}',
            status: "completed",
          },
        ],
      }
    return {
      usage,
      output: [
        {
          type: "message",
          role: "assistant",
          status: "completed",
          content: [{ type: "output_text", text: "5" }],
        },
      ],
    }
  },
  async *getStreamedResponse() {},
}
const add = tool({
  name: "add",
  description: "add",
  parameters: z.object({ a: z.number(), b: z.number() }),
  execute: async ({ a, b }) => String(a + b),
})
const agent = new Agent({ name: "t", instructions: "x", model: fake, tools: [add] })
try {
  const r = await run(agent, "2+3?")
  console.log(
    JSON.stringify({
      ok: true,
      final: r.finalOutput,
      modelCalls: calls,
      usage: {
        in: r.state.usage.inputTokens,
        out: r.state.usage.outputTokens,
        requests: r.state.usage.requests,
      },
      stateSerializable: typeof r.state.toString() === "string",
    }),
  )
} catch (e) {
  console.log(JSON.stringify({ ok: false, err: String((e as Error).message).slice(0, 300) }))
}
const ac = new AbortController()
ac.abort()
try {
  await run(agent, "again", { signal: ac.signal })
  console.log('{"abort":"not honoured"}')
} catch (e) {
  console.log(JSON.stringify({ abort: (e as Error).name }))
}
