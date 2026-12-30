import {
  AckPolicy,
  type JetStreamClient,
  JetStreamApiCodes,
  JetStreamApiError,
  type JetStreamManager,
  jetstream,
  jetstreamManager,
} from "@nats-io/jetstream"
import { connect, headers, type NatsConnection } from "@nats-io/transport-node"
import { pack, unpack } from "msgpackr"
import { Envelope, subjectFor } from "../domain/envelope.ts"
import { type Redacted, reveal } from "../redacted.ts"

/** Window in which JetStream drops a publish that repeats a `Nats-Msg-Id`. */
const DUPLICATE_WINDOW_MS = 120_000
const ACK_WAIT_MS = 30_000
const NANOS_PER_MS = 1_000_000
const MS_PER_DAY = 86_400_000

export interface BrokerOptions {
  readonly url: string
  readonly user: string
  readonly password: string | Redacted<string>
  /** Require TLS, verifying the server against `caFile` or the system's authorities. */
  readonly tls?: { readonly caFile?: string | undefined } | undefined
  readonly stream: string
  readonly subjectPrefix: string
  /**
   * Days the stream keeps a message; 0 keeps everything. When given, an existing stream
   * is brought to this age. Left out, an existing stream is not altered.
   */
  readonly maxAgeDays?: number | undefined
}

export interface Broker extends AsyncDisposable {
  readonly nc: NatsConnection
  readonly js: JetStreamClient
  readonly jsm: JetStreamManager
  readonly stream: string
  readonly subjectPrefix: string
}

function isNotFound(err: unknown): boolean {
  if (!(err instanceof JetStreamApiError)) return false
  const code = err.apiError().err_code
  return code === JetStreamApiCodes.StreamNotFound || code === JetStreamApiCodes.ConsumerNotFound
}

/**
 * Connects (retrying forever) and makes sure the stream exists. The only thing it ever
 * changes on an existing stream is how long messages are kept, and only when asked.
 */
export async function openBroker(o: BrokerOptions): Promise<Broker> {
  const nc = await connect({
    servers: o.url,
    user: o.user,
    pass: reveal(o.password),
    ...(o.tls !== undefined && {
      tls: o.tls.caFile === undefined ? {} : { caFile: o.tls.caFile },
    }),
    name: "bunny-warren",
    waitOnFirstConnect: true,
    maxReconnectAttempts: -1,
  })
  const jsm = await jetstreamManager(nc)
  const maxAge = o.maxAgeDays === undefined ? undefined : o.maxAgeDays * MS_PER_DAY * NANOS_PER_MS
  try {
    const info = await jsm.streams.info(o.stream)
    if (maxAge !== undefined && info.config.max_age !== maxAge) {
      await jsm.streams.update(o.stream, { max_age: maxAge })
    }
  } catch (err) {
    if (!isNotFound(err)) throw err
    await jsm.streams.add({
      name: o.stream,
      subjects: [`${o.subjectPrefix}.v1.>`],
      duplicate_window: DUPLICATE_WINDOW_MS * NANOS_PER_MS,
      ...(maxAge !== undefined && { max_age: maxAge }),
    })
  }
  return {
    nc,
    js: jetstream(nc),
    jsm,
    stream: o.stream,
    subjectPrefix: o.subjectPrefix,
    async [Symbol.asyncDispose]() {
      await nc.drain()
    },
  }
}

/** Publishes one envelope. Repeating it within the duplicate window stores nothing new. */
export async function publishEnvelope(broker: Broker, envelope: Envelope): Promise<void> {
  const h = headers()
  if (envelope.traceparent !== undefined) h.set("traceparent", envelope.traceparent)
  h.set("Warren-Correlation-Id", envelope.correlationId)
  await broker.js.publish(subjectFor(broker.subjectPrefix, envelope), pack(envelope), {
    msgID: envelope.id,
    headers: h,
  })
}

/** Decodes and validates a broker message body. Throws on anything that isn't an envelope. */
export function decodeEnvelope(data: Uint8Array): Envelope {
  return Envelope.parse(unpack(data))
}

/** Creates the durable pull consumer if missing. `filter` is a subject relative to the prefix. */
export async function ensureConsumer(broker: Broker, name: string, filter = ">"): Promise<void> {
  try {
    await broker.jsm.consumers.info(broker.stream, name)
  } catch (err) {
    if (!isNotFound(err)) throw err
    await broker.jsm.consumers.add(broker.stream, {
      durable_name: name,
      ack_policy: AckPolicy.Explicit,
      ack_wait: ACK_WAIT_MS * NANOS_PER_MS,
      filter_subject: `${broker.subjectPrefix}.v1.${filter}`,
    })
  }
}
