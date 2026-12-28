/**
 * E1 — duplicate delivery. See docs/experiments/E1-duplicate-delivery.md.
 * Usage: bun experiments/e1-duplicate-delivery.ts [events=1000] [repetitions=5]
 */
import { pack } from "msgpackr"
import type { Envelope } from "../src/domain/envelope.ts"
import { subjectFor } from "../src/domain/envelope.ts"
import { startConsumer } from "../src/events/consume.ts"
import { relayOnce } from "../src/events/relay.ts"
import { openLab, out, runOf, until } from "./lib.ts"

const N = Number(process.argv[2] ?? 1000)
const REPS = Number(process.argv[3] ?? 5)

for (let rep = 1; rep <= REPS; rep++) {
  await using lab = await openLab("e1")
  const run = runOf(lab)
  let handlerCalls = 0
  const consumerName = `e1-${run}`
  await using _consumer = await startConsumer(lab.sql, lab.broker, {
    name: consumerName,
    filter: `${lab.projectId}.experiment.>`,
    handler: async (e, tx) => {
      handlerCalls++
      await tx`INSERT INTO experiment_effect (run, event_id) VALUES (${run}, ${e.id})`
    },
  })
  const drain = async (): Promise<void> => {
    while ((await relayOnce(lab.sql, lab.broker)) > 0) {
      /* next batch */
    }
  }
  const settled = (): Promise<number> =>
    until(async () => {
      const i = await lab.broker.jsm.consumers.info(lab.broker.stream, consumerName)
      return i.num_pending === 0 && i.num_ack_pending === 0
    }, 120_000)

  const ids = Array.from({ length: N }, () => Bun.randomUUIDv7())
  for (const [i, id] of ids.entries()) await lab.post(id, { i })

  // Phase 0: normal delivery.
  await drain()
  await settled()
  const base = await lab.streamMessages()

  // Phase A: the relay forgets it published (crash before commit) and republishes
  // everything inside the broker's duplicate window.
  await lab.sql`
    UPDATE outbox SET published_at = NULL
    WHERE seq IN (SELECT seq FROM event_log WHERE project_id = ${lab.projectId})`
  await drain()
  await settled()
  const afterA = await lab.streamMessages()

  // Phase B: the same events arrive as new broker messages (what a republish outside
  // the duplicate window looks like): no message id, so the broker stores them again.
  const rows = (await lab.sql`
    SELECT envelope FROM event_log
    WHERE project_id = ${lab.projectId} AND type = 'experiment.sample.recorded'`) as {
    envelope: Envelope | string
  }[]
  for (const r of rows) {
    const e = (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as Envelope
    await lab.broker.js.publish(subjectFor(lab.broker.subjectPrefix, e), pack(e))
  }
  await settled()
  const afterB = await lab.streamMessages()

  const effects = await lab.effects()
  out({
    experiment: "E1",
    rep,
    events: N,
    streamAfterNormal: base,
    streamAddedByRelayRepublish: afterA - base,
    streamAddedByRawRepublish: afterB - afterA,
    handlerCalls,
    effectRows: effects.rows,
    duplicateEffects: effects.duplicated,
  })
}
