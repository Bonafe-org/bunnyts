/**
 * E12 — what a container per execution costs. See ../warren/docs/experiments/E12-container-overhead.md.
 * Usage: bun experiments/e12-container-overhead.ts [runs=30] [container|gvisor]
 * Needs a reachable container engine and the test image already pulled.
 */
import { type Engine, hasImage, run, sweep } from "../src/docker.ts"
import { loadPolicy, plan } from "../src/policy.ts"
import { TEST_IMAGE } from "../test/image.ts"

const RUNS = Number(process.argv[2] ?? 30)
const isolation = process.argv[3] ?? "container"
const engine: Engine = { bin: "docker", owner: `e12-${process.pid}` }
if (!(await hasImage(engine, TEST_IMAGE))) throw new Error(`pull ${TEST_IMAGE} first`)
const policy = loadPolicy({
  profiles: {
    shell: {
      image: TEST_IMAGE,
      isolation,
      limits: { timeoutMs: 30_000, memoryMb: 64, cpus: 1, pids: 32, outputBytes: 1000 },
    },
  },
})
const never = new AbortController().signal
const q = (v: number[], p: number) =>
  [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))]!

async function series(command: string[], parallel: number): Promise<number[]> {
  const times: number[] = []
  for (let i = 0; i < RUNS; i += parallel) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(parallel, RUNS - i) }, async () => {
        const started = performance.now()
        const r = await run(
          engine,
          Bun.randomUUIDv7(),
          plan(policy, { profile: "shell", command }),
          never,
        )
        if (r.outcome !== "exited" || r.exitCode !== 0) throw new Error(`unexpected ${r.outcome}`)
        return performance.now() - started
      }),
    )
    times.push(...batch)
  }
  return times
}

// The bare program on the host, for scale: a process start without a container.
const bare: number[] = []
for (let i = 0; i < RUNS; i++) {
  const started = performance.now()
  await Bun.spawn(["docker", "version", "--format", "x"], { stdout: "ignore", stderr: "ignore" })
    .exited
  bare.push(performance.now() - started)
}
const one = await series(["true"], 1)
const four = await series(["true"], 4)
const kill = []
for (let i = 0; i < Math.min(RUNS, 10); i++) {
  const started = performance.now()
  const r = await run(
    engine,
    Bun.randomUUIDv7(),
    plan(policy, { profile: "shell", command: ["sleep", "60"], limits: { timeoutMs: 1000 } }),
    never,
  )
  if (r.outcome !== "timed_out") throw new Error(`unexpected ${r.outcome}`)
  kill.push(performance.now() - started - 1000)
}
const row = (v: number[]) => ({
  median: Math.round(q(v, 0.5)),
  p95: Math.round(q(v, 0.95)),
  max: Math.round(Math.max(...v)),
})
process.stdout.write(
  `${JSON.stringify({ runs: RUNS, isolation, engineRoundTripMs: row(bare), oneAtATimeMs: row(one), fourAtOnceMs: row(four), killAfterTimeoutMs: row(kill), leftBehind: await sweep(engine) })}\n`,
)
