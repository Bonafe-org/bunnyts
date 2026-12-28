import { z } from "zod"
import { ActorKind } from "./actor.ts"

/** Version of the envelope itself. Payload contracts are versioned by `schemaVersion`. */
export const ENVELOPE_VERSION = 1

/** `area.thing.happened`: at least two lowercase dot-separated segments. */
export const EventType = z
  .string()
  .max(120)
  .regex(
    /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/,
    "expected dotted lowercase, e.g. test.run.finished",
  )

export const TRACEPARENT = /^[0-9a-f]{2}-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/

const short = z.string().min(1).max(200)

export const EventContext = z.strictObject({
  repository: short.optional(),
  commit: short.optional(),
  branch: short.optional(),
  taskId: z.uuid().optional(),
  leaseId: z.uuid().optional(),
  experimentId: z.uuid().optional(),
  agentId: z.uuid().optional(),
  workerId: z.uuid().optional(),
})
export type EventContext = z.infer<typeof EventContext>

export const Provenance = z.strictObject({
  tool: z.strictObject({ name: short, version: short }).optional(),
  machine: short.optional(),
  executionId: short.optional(),
})
export type Provenance = z.infer<typeof Provenance>

/** What a client sends. The server fills in project, actor and anything left out. */
export const EventInput = z.strictObject({
  id: z.uuid().optional(),
  type: EventType,
  schemaVersion: z.number().int().min(1),
  time: z.iso.datetime({ offset: true }).optional(),
  correlationId: z.uuid().optional(),
  causationId: z.uuid().optional(),
  context: EventContext.optional(),
  payload: z.record(z.string(), z.unknown()),
  provenance: Provenance.optional(),
})
export type EventInput = z.infer<typeof EventInput>

export const Envelope = z.strictObject({
  specVersion: z.literal(ENVELOPE_VERSION),
  id: z.uuid(),
  type: EventType,
  schemaVersion: z.number().int().min(1),
  time: z.iso.datetime({ offset: true }),
  projectId: z.uuid(),
  actor: z.strictObject({ id: z.uuid(), kind: ActorKind }),
  correlationId: z.uuid(),
  causationId: z.uuid().optional(),
  context: EventContext,
  payload: z.record(z.string(), z.unknown()),
  provenance: Provenance,
  traceparent: z.string().regex(TRACEPARENT).optional(),
})
export type Envelope = z.infer<typeof Envelope>

export interface EnvelopeDefaults {
  readonly projectId: string
  readonly actor: { readonly id: string; readonly kind: ActorKind }
  readonly correlationId?: string | undefined
  readonly traceparent?: string | undefined
  readonly now?: Date
}

/** Builds the stored envelope from validated client input. Pure apart from id/time defaults. */
export function buildEnvelope(input: EventInput, d: EnvelopeDefaults): Envelope {
  return {
    specVersion: ENVELOPE_VERSION,
    id: input.id ?? Bun.randomUUIDv7(),
    type: input.type,
    schemaVersion: input.schemaVersion,
    time: input.time ?? (d.now ?? new Date()).toISOString(),
    projectId: d.projectId,
    actor: { id: d.actor.id, kind: d.actor.kind },
    correlationId: input.correlationId ?? d.correlationId ?? Bun.randomUUIDv7(),
    ...(input.causationId !== undefined && { causationId: input.causationId }),
    context: input.context ?? {},
    payload: input.payload,
    provenance: input.provenance ?? {},
    ...(d.traceparent !== undefined &&
      TRACEPARENT.test(d.traceparent) && { traceparent: d.traceparent }),
  }
}

/** NATS subject for an event: `<prefix>.v1.<projectId>.<type>`. */
export function subjectFor(prefix: string, e: Pick<Envelope, "projectId" | "type">): string {
  return `${prefix}.v${ENVELOPE_VERSION}.${e.projectId}.${e.type}`
}
