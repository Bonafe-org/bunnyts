#!/usr/bin/env bun
/** EXP-0015: what `agentRoutes()` adds to each streamed event of a run, measured in-process. */

import { resolve } from "node:path"
import { Bunny } from "../../packages/core/src/index.ts"
import { agentRoutes } from "../../packages/langchain/src/index.ts"
import { type Variant, printRecord, runExperiment, writeRecord } from "./experiment.ts"

const EVENTS = Number(process.env.LAB_EVENTS ?? 500)
const BLOCKS = Number(process.env.LAB_BLOCKS ?? 40)
const SEED = Number(process.env.LAB_SEED ?? 20261228)

/** One model token of a streamed answer, in the shape LangGraph's `messages` mode gives. */
const chunk = (i: number) => [
  "messages",
  [{ type: "ai", content: `token ${i} ` }, { node: "model" }],
]

/** A runnable that does no work, so only the adapter is timed. */
const runnable = {
  invoke: async () => ({}),
  stream: async () =>
    (async function* () {
      for (let i = 0; i < EVENTS; i++) yield chunk(i)
    })(),
}

const body = {
  "~standard": {
    version: 1 as const,
    vendor: "lab",
    validate: (value: unknown) => ({ value: value as { question: string } }),
  },
}
const app = new Bunny().router({ chat: agentRoutes("/chat", runnable, { body }) }).build()

const variants: Variant[] = [
  {
    id: "direct",
    description: "iterate runnable.stream() and JSON.stringify each chunk",
    trial: async () => {
      const started = Bun.nanoseconds()
      let bytes = 0
      for await (const each of await runnable.stream()) bytes += JSON.stringify(each).length
      if (bytes === 0) throw new Error("direct: nothing streamed")
      return (Bun.nanoseconds() - started) / EVENTS
    },
  },
  {
    id: "route",
    description: "POST /chat/stream through app.fetch(), reading the whole SSE body",
    trial: async () => {
      const started = Bun.nanoseconds()
      const response = await app.fetch(
        new Request("http://localhost/chat/stream", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: '{"question":"hi"}',
        }),
      )
      const text = await response.text()
      const elapsed = Bun.nanoseconds() - started
      const events = text.split("event: messages").length - 1
      if (response.status !== 200 || events !== EVENTS || !text.includes("event: end")) {
        throw new Error(`route: status ${response.status}, ${events} events`)
      }
      return elapsed / EVENTS
    },
  },
]

const record = await runExperiment({
  id: "EXP-0015",
  title: "Per-event cost of agentRoutes() on a streamed run",
  hypothesis:
    "Serving a run through agentRoutes() costs under 20 µs per streamed event more than " +
    "iterating the runnable directly.",
  unit: "ns/event",
  baseline: "direct",
  variants,
  blocks: BLOCKS,
  warmupTrials: 3,
  seed: SEED,
  parameters: {
    eventsPerRun: EVENTS,
    streamMode: "messages",
    dispatch: "app.fetch(), in-process, one run at a time",
    includes: "request validation, usage tracking, SSE framing, response body read",
    mode: "JIT",
  },
})

printRecord(record)
// LAB_OUT redirects the record, so scheduled runs never rewrite the committed one.
const out = process.env.LAB_OUT
  ? resolve(process.env.LAB_OUT, "EXP-0015.json")
  : resolve(import.meta.dir, "../../docs/experiments/results/EXP-0015.json")
await writeRecord(record, out)
console.log(`wrote ${out}`)
