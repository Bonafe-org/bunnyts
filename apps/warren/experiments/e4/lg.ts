/** E4, LangGraph.js on Bun. One mode per process so crashes are real process deaths. */
import { SQL } from "bun"
const t0 = performance.now()
const { Annotation, Command, END, interrupt, START, StateGraph } =
  await import("@langchain/langgraph")
const { PostgresSaver } = await import("@langchain/langgraph-checkpoint-postgres")
const importMs = performance.now() - t0

const [mode, thread = "t", arg] = process.argv.slice(2)
const url = process.env["E4_DATABASE_URL"]!
const sql = new SQL(url)
const out = (o: Record<string, unknown>): void =>
  void process.stdout.write(`${JSON.stringify(o)}\n`)

if (mode === "cold") {
  out({
    runtime: "langgraph",
    importMs: Math.round(importMs),
    rssMb: Math.round(process.memoryUsage.rss() / 1e6),
  })
  process.exit(0)
}

const State = Annotation.Root({
  log: Annotation<string[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),
})
const STEPS = ["s1", "s2", "s3", "s4", "s5"]
const crashAt = mode === "run" ? arg : undefined

function step(name: string) {
  return async (_: typeof State.State, config: { signal?: AbortSignal }) => {
    if (mode === "interrupt" && name === "s3") {
      const answer = interrupt("approve s3?")
      await sql`INSERT INTO e4.effect (thread, step, pid) VALUES (${thread}, ${`s3:${answer}`}, ${process.pid})`
      return { log: [`s3:${answer}`] }
    }
    // The side effect an agent tool would have.
    await sql`INSERT INTO e4.effect (thread, step, pid) VALUES (${thread}, ${name}, ${process.pid})`
    if (crashAt === name) process.exit(137) // dies after the effect, before the checkpoint
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, 200)
      config.signal?.addEventListener(
        "abort",
        () => (clearTimeout(t), reject(new Error("aborted in node"))),
      )
    })
    return { log: [name] }
  }
}

let g = new StateGraph(State) as any
for (const s of STEPS) g = g.addNode(s, step(s))
g = g.addEdge(START, "s1")
STEPS.forEach((s, i) => (g = g.addEdge(s, STEPS[i + 1] ?? END)))
const saver = PostgresSaver.fromConnString(url, { schema: "e4lg" })
if (mode === "setup") {
  await sql`CREATE SCHEMA IF NOT EXISTS e4`
  await sql`CREATE TABLE IF NOT EXISTS e4.effect (thread text, step text, pid int, at timestamptz DEFAULT now())`
  await saver.setup()
  out({ setup: "ok" })
  process.exit(0)
}
const graph = g.compile({ checkpointer: saver })
const config = { configurable: { thread_id: thread } }
const effects = async (): Promise<string[]> =>
  (
    (await sql`SELECT step FROM e4.effect WHERE thread = ${thread} ORDER BY at`) as {
      step: string
    }[]
  ).map((r) => r.step)

try {
  if (mode === "run" || mode === "interrupt") {
    const r = await graph.invoke({ log: [] }, config)
    out({ mode, log: r.log, interrupted: r.__interrupt__ !== undefined, effects: await effects() })
  } else if (mode === "resume") {
    const before = await graph.getState(config)
    const r = await graph.invoke(arg === undefined ? null : new Command({ resume: arg }), config)
    out({ mode, nextBefore: before.next, log: r.log, effects: await effects() })
  } else if (mode === "abort") {
    const ac = new AbortController()
    setTimeout(() => ac.abort(), 300)
    const t = performance.now()
    let error = "none"
    try {
      await graph.invoke({ log: [] }, { ...config, signal: ac.signal })
    } catch (e) {
      error = (e as Error).name
    }
    const stoppedAfterMs = Math.round(performance.now() - t - 300)
    await Bun.sleep(1500) // would later nodes still run?
    const state = await graph.getState(config)
    out({
      mode,
      error,
      stoppedAfterMs,
      effects: await effects(),
      next: state.next,
      checkpointLog: state.values.log,
    })
  }
} catch (e) {
  out({ mode, failed: String((e as Error).message).slice(0, 300) })
}
await sql.close()
process.exit(0)
