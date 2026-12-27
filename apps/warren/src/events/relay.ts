import type { SQL } from "bun"
import type { Envelope } from "../domain/envelope.ts"
import { log, withSpan } from "../telemetry.ts"
import { type Broker, publishEnvelope } from "./broker.ts"

const BATCH = 100

/**
 * Publishes one batch of pending outbox rows in `seq` order and marks them published.
 * A crash between publish and commit republishes the batch next time; the broker drops
 * those repeats by message id. Concurrent relays skip each other's rows.
 */
export async function relayOnce(sql: SQL, broker: Broker): Promise<number> {
  return sql.begin(async (tx) => {
    const rows = (await tx`
      SELECT o.seq, e.envelope
      FROM outbox o JOIN event_log e ON e.seq = o.seq
      WHERE o.published_at IS NULL
      ORDER BY o.seq
      LIMIT ${BATCH}
      FOR UPDATE OF o SKIP LOCKED`) as { seq: string | number | bigint; envelope: unknown }[]
    for (const row of rows) {
      const envelope = (
        typeof row.envelope === "string" ? JSON.parse(row.envelope) : row.envelope
      ) as Envelope
      await withSpan("warren.relay.publish", { "warren.event.type": envelope.type }, () =>
        publishEnvelope(broker, envelope),
      )
      await tx`UPDATE outbox SET published_at = now() WHERE seq = ${String(row.seq)}`
    }
    return rows.length
  })
}

export interface Relay extends AsyncDisposable {
  /** Ask for a pass now instead of waiting for the next tick. */
  wake(): void
}

/** Runs `relayOnce` until disposed: immediately after `wake()`, otherwise every `intervalMs`. */
export function startRelay(sql: SQL, broker: Broker, intervalMs = 500): Relay {
  let stopped = false
  let wakeUp: (() => void) | null = null

  const loop = (async () => {
    while (!stopped) {
      let published = 0
      try {
        published = await relayOnce(sql, broker)
      } catch (err) {
        log("warn", "relay pass failed; will retry", { error: (err as Error).name })
      }
      if (published === BATCH) continue
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, intervalMs)
        wakeUp = () => {
          clearTimeout(timer)
          resolve()
        }
      })
      wakeUp = null
    }
  })()

  return {
    wake: () => wakeUp?.(),
    async [Symbol.asyncDispose]() {
      stopped = true
      wakeUp?.()
      await loop
    },
  }
}
