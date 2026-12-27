import type { SQL } from "bun"
import type { Envelope } from "../domain/envelope.ts"
import { instruments, log, withSpan } from "../telemetry.ts"
import { type Broker, decodeEnvelope, ensureConsumer } from "./broker.ts"

const RETRY_DELAY_MS = 1_000
const MAX_DELIVERIES = 5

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
  /**
   * Deliveries after which a failing event is set aside in `dead_event` instead of being
   * retried again. Defaults to 5. One bad event must not block everything behind it.
   */
  readonly maxDeliveries?: number
  /** Delay before a failed event is redelivered. Defaults to 1 s. */
  readonly retryDelayMs?: number
}

/**
 * Starts a durable pull consumer. Delivery is at-least-once; redeliveries of an event this
 * consumer already handled are acknowledged without calling the handler. A handler error
 * rolls back and the message is redelivered after a short delay, up to `maxDeliveries`;
 * then the event is recorded in `dead_event` and skipped. Undecodable messages are
 * terminated at once.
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
              else instruments.duplicatesSkipped.add(1, { consumer: o.name })
            }),
        )
        instruments.consumeLatencyMs.record(Date.now() - new Date(event.time).getTime(), {
          consumer: o.name,
        })
        m.ack()
      } catch (err) {
        const deliveries = m.info.deliveryCount
        const fields = {
          consumer: o.name,
          eventId: event.id,
          correlationId: event.correlationId,
          deliveries,
          error: (err as Error).name,
        }
        instruments.handlerFailures.add(1, { consumer: o.name })
        if (deliveries < (o.maxDeliveries ?? MAX_DELIVERIES)) {
          log("warn", "handler failed; will redeliver", fields)
          m.nak(o.retryDelayMs ?? RETRY_DELAY_MS)
          continue
        }
        try {
          const message = err instanceof Error ? err.message : "handler failed"
          await sql`
            INSERT INTO dead_event (consumer, event_id, deliveries, error)
            VALUES (${o.name}, ${event.id}, ${deliveries}, ${message.slice(0, 2000)})
            ON CONFLICT (consumer, event_id)
            DO UPDATE SET deliveries = EXCLUDED.deliveries, error = EXCLUDED.error,
                          failed_at = now()`
          instruments.deadEvents.add(1, { consumer: o.name })
          log("error", "event set aside after repeated failures", fields)
          m.term("max deliveries")
        } catch {
          // Could not record it: keep the message so it is not lost silently.
          m.nak(o.retryDelayMs ?? RETRY_DELAY_MS)
        }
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

/**
 * Gives a consumer another go at the events it set aside: forgets the failures and
 * queues those events for publication again. Returns how many.
 */
export async function retryDeadEvents(sql: SQL, consumer: string): Promise<number> {
  return sql.begin(async (tx) => {
    const dead = (await tx`
      DELETE FROM dead_event WHERE consumer = ${consumer} RETURNING event_id`) as {
      event_id: string
    }[]
    if (dead.length === 0) return 0
    await tx`
      UPDATE outbox SET published_at = NULL
      WHERE seq IN (SELECT seq FROM event_log
                    WHERE id = ANY(${tx.array(
                      dead.map((d) => d.event_id),
                      "UUID",
                    )}))`
    return dead.length
  })
}
