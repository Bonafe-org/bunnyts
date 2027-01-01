import { z } from "zod"

export const TaskState = z.enum([
  "proposed",
  "queued",
  "leased",
  "running",
  "succeeded",
  "failed",
  "cancelled",
  "rejected",
])
export type TaskState = z.infer<typeof TaskState>

export const TERMINAL: ReadonlySet<TaskState> = new Set([
  "succeeded",
  "failed",
  "cancelled",
  "rejected",
])

/**
 * Kinds of actor whose tasks wait for a person. An agent decides what to ask for from
 * text it read, and a worker's token lives where agent code runs.
 */
export const NEEDS_APPROVAL: ReadonlySet<string> = new Set(["agent", "worker"])

export const Decision = z.strictObject({ note: z.string().min(1).max(500).optional() })
export type Decision = z.infer<typeof Decision>

export const Label = z.string().regex(/^[a-z0-9][a-z0-9._:-]{0,62}$/)

export const TaskKind = z.string().regex(/^[a-z][a-z0-9_.-]{0,62}$/)

export const NewTask = z.strictObject({
  /** Idempotency key. Send your own to make a retried create safe. */
  id: z.uuid().optional(),
  kind: TaskKind,
  input: z.record(z.string(), z.unknown()).default({}),
  requiredLabels: z.array(Label).max(16).default([]),
  maxAttempts: z.number().int().min(1).max(20).default(3),
})
export type NewTask = z.infer<typeof NewTask>

export interface Task {
  readonly id: string
  readonly projectId: string
  readonly kind: string
  readonly input: Record<string, unknown>
  readonly requiredLabels: readonly string[]
  readonly state: TaskState
  readonly attempt: number
  readonly maxAttempts: number
  readonly cancelRequested: boolean
  readonly result: Record<string, unknown> | null
  readonly error: string | null
  readonly correlationId: string
  readonly createdBy: string
  readonly createdAt: string
  readonly finishedAt: string | null
  /** Who approved or rejected a proposed task, when and with what note. */
  readonly decidedBy: string | null
  readonly decidedAt: string | null
  readonly decisionNote: string | null
}
