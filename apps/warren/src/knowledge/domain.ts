import { z } from "zod"

const text = (max: number) => z.string().trim().min(1).max(max)

/** Something a claim rests on. `ref` is an id inside Warren or a URL, depending on `type`. */
export const Evidence = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("event"), ref: z.uuid(), note: text(1000).optional() }),
  z.strictObject({ type: z.literal("task"), ref: z.uuid(), note: text(1000).optional() }),
  z.strictObject({ type: z.literal("experiment"), ref: z.uuid(), note: text(1000).optional() }),
  z.strictObject({ type: z.literal("url"), ref: z.url().max(2000), note: text(1000).optional() }),
  z.strictObject({ type: z.literal("note"), ref: text(4000) }),
])
export type Evidence = z.infer<typeof Evidence>

export const KnowledgeInput = z.strictObject({
  /** Idempotency key. */
  id: z.uuid(),
  statement: text(4000),
  tags: z
    .array(z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/))
    .max(20)
    .default([]),
  evidence: z.array(Evidence).max(50).default([]),
  /** The task during which this was learned, if any. */
  taskId: z.uuid().optional(),
  /** A verified record this one is meant to replace once it is verified itself. */
  supersedes: z.uuid().optional(),
})
export type KnowledgeInput = z.infer<typeof KnowledgeInput>

export const AddEvidence = z.strictObject({ evidence: z.array(Evidence).min(1).max(50) })
export const Decision = z.strictObject({ note: text(2000) })

export const KNOWLEDGE_STATUS = [
  "observed",
  "proposed",
  "verified",
  "rejected",
  "superseded",
] as const
export type KnowledgeStatus = (typeof KNOWLEDGE_STATUS)[number]

export const ExperimentPlan = z.strictObject({
  title: text(200),
  hypothesis: text(4000),
  baseline: text(4000),
  variables: text(4000),
  environment: text(4000),
  metrics: text(4000),
  expected: text(4000),
  plannedRepetitions: z.number().int().min(1).max(100_000),
})
export type ExperimentPlan = z.infer<typeof ExperimentPlan>

export const ExperimentResult = z.strictObject({
  repetitions: z.number().int().min(1).max(100_000),
  result: text(20_000),
  interpretation: text(20_000),
  /** The exact commands or steps that reproduce it. */
  reproduce: text(20_000),
  hypothesisHeld: z.boolean(),
})
export type ExperimentResult = z.infer<typeof ExperimentResult>
