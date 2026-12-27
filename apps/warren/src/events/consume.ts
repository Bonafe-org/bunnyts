import type { SQL } from "bun"
import type { Envelope } from "../domain/envelope.ts"
import { log, withSpan } from "../telemetry.ts"
import { type Broker, decodeEnvelope, ensureConsumer } from "./broker.ts"

const RETRY_DELAY_MS = 1_000

/**
 * Runs inside a database transaction that also records the event as processed.
 * Writes made through `tx` therefore happen exactly once per event. Anything outside
 * the database (HTTP calls, files) can still repeat and must be idempotent on `event.id`.
 */
export type EventHandler = (event: Envelope, tx: SQL) => Promise<void>

export interface ConsumerOptions {
  /** Durable name. Also the dedupe key, so two consumers never share one. */
  readonly name: string
  /** Subject filter relative to the prefix, e.g. `<projectId>.>`. Defaults to everything. */
  readonly filter?: string
  readonly handler: EventHandler
}

/**
 * Starts a durable pull consumer. Delivery is at-least-once; redeliveries of an event this
 * consumer already handled are acknowledged without calling the handler. A handler error
 * rolls back and the message is redelivered after a short delay. Undecodable messages
 * are terminated, not retried.
 */
export async function startConsumer(
  sql: SQL,
  broker: Broker,
  o: ConsumerOptions,
): Promise<AsyncDisposable> {
  await ensureConsumer(broker, o.name, o.filter)
  const consumer = await broker.js.consumers.get(broker.stream, o.name)
  const messages = await consumer.consume({ max_messages: 50 })

  const loop = (async () => {
    for await (const m of messages) {
      let event: Envelope
      try {
        event = decodeEnvelope(m.data)
      } catch {
        log("error", "dropping undecodable message", { consumer: o.name, subject: m.subject })
        m.term("undecodable")
        continue
      }
      try {
        await withSpan(
          "warren.consume",
          { "warren.consumer": o.name, "warren.event.type": event.type },
          () =>
            sql.begin(async (tx) => {
              const first = await tx`
                INSERT INTO processed_event (consumer, event_id)
                VALUES (${o.name}, ${event.id})
                ON CONFLICT DO NOTHING
                RETURNING event_id`
              if (first.length > 0) await o.handler(event, tx)
            }),
        )
        m.ack()
      } catch (err) {
        log("warn", "handler failed; will redeliver", {
          consumer: o.name,
          eventId: event.id,
          correlationId: event.correlationId,
          error: (err as Error).name,
        })
        m.nak(RETRY_DELAY_MS)
      }
    }
  })()

  return {
    async [Symbol.asyncDispose]() {
      messages.stop()
      await loop
    },
  }
}
