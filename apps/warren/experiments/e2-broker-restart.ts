/**
 * E2 — broker restart under load. See docs/experiments/E2-broker-restart.md.
 * Usage: bun experiments/e2-broker-restart.ts [mode=restart|outage] [repetitions=5]
 *   restart: `docker restart` the NATS container.
 *   outage:  `docker stop`, wait 10 s, `docker start`.
 */
import { startConsumer } from "../src/events/consume.ts"
import { startRelay } from "../src/events/relay.ts"
import { openLab, out, runOf, until } from "./lib.ts"

const MODE = process.argv[2] === "outage" ? "outage" : "restart"
const REPS = Number(process.argv[3] ?? 5)
const CONTAINER = process.env["WARREN_NATS_CONTAINER"] ?? "bunny-warren-nats-1"
const RATE_PER_S = 200
const LOAD_MS = 20_000
const FAULT_AT_MS = 5_000
const OUTAGE_MS = 10_000

async function docker(...args: string[]): Promise<void> {
  const p = Bun.spawn(["docker", ...args], { stdout: "ignore", stderr: "pipe" })
  if ((await p.exited) !== 0) throw new Error(`docker ${args[0]} failed`)
}

for (let rep = 1; rep <= REPS; rep++) {
  await using lab = await openLab("e2")
  const run = runOf(lab)
  let handlerCalls = 0
  await using _consumer = await startConsumer(lab.sql, lab.broker, {
    name: `e2-${run}`,
    filter: `${lab.projectId}.experiment.>`,
    handler: async (e, tx) => {
      handlerCalls++
      await tx`INSERT INTO experiment_effect (run, event_id) VALUES (${run}, ${e.id})`
    },
  })
  await using _relay = startRelay(lab.sql, lab.broker, 200)

  let accepted = 0
  let rejected = 0
  let brokerBackAt = 0
  const started = performance.now()

  // Outbox backlog over time. "Recovered" = first sample after the broker is back where
  // the backlog is no more than half a second of load.
  let peakBacklog = 0
  let recoveredAt = 0
  let sampling = true
  const sampler = (async () => {
    while (sampling) {
      const backlog = await lab.pending()
      if (backlog > peakBacklog) peakBacklog = backlog
      if (brokerBackAt > 0 && recoveredAt === 0 && backlog <= RATE_PER_S / 2) {
        recoveredAt = performance.now()
      }
      await Bun.sleep(100)
    }
  })()

  const fault = (async () => {
    await Bun.sleep(FAULT_AT_MS)
    if (MODE === "restart") {
      await docker("restart", "-t", "2", CONTAINER)
    } else {
      await docker("stop", "-t", "2", CONTAINER)
      await Bun.sleep(OUTAGE_MS)
      await docker("start", CONTAINER)
    }
    brokerBackAt = performance.now()
  })()

  // Fixed-rate open loop: the sender does not slow down when the broker is away.
  const inFlight: Promise<void>[] = []
  const total = (RATE_PER_S * LOAD_MS) / 1000
  for (let i = 0; i < total; i++) {
    const due = started + (i * 1000) / RATE_PER_S
    const wait = due - performance.now()
    if (wait > 0) await Bun.sleep(wait)
    inFlight.push(
      lab.post(Bun.randomUUIDv7(), { i }).then((status) => {
        if (status === 201) accepted++
        else rejected++
      }),
    )
  }
  await Promise.all(inFlight)
  await fault
  const loadEndedAt = performance.now()

  let effects = { rows: 0, duplicated: 0 }
  let converged = true
  try {
    await until(async () => (await lab.pending()) === 0, 120_000)
    await until(async () => {
      effects = await lab.effects()
      return effects.rows >= accepted
    }, 120_000)
  } catch {
    converged = false
    effects = await lab.effects()
  }
  const doneAt = performance.now()
  sampling = false
  await sampler
  // +1: the project-created event is in the stream but outside the consumer's filter.
  const inStream = (await lab.streamMessages()) - 1

  out({
    experiment: "E2",
    mode: MODE,
    rep,
    sent: total,
    accepted,
    rejected,
    inStream,
    lostInStream: accepted - inStream,
    effectRows: effects.rows,
    lostEffects: accepted - (effects.rows - effects.duplicated),
    duplicateEffects: effects.duplicated,
    handlerCalls,
    converged,
    peakOutboxBacklog: peakBacklog,
    msBrokerBackToBacklogRecovered:
      recoveredAt === 0 ? null : Math.round(recoveredAt - brokerBackAt),
    msLoadEndToConverged: Math.round(doneAt - loadEndedAt),
  })
}
