import { z } from "zod"

export const TaskState = z.enum(["queued", "leased", "running", "succeeded", "failed", "cancelled"])
export type TaskState = z.infer<typeof TaskState>

export const TERMINAL: ReadonlySet<TaskState> = new Set(["succeeded", "failed", "cancelled"])

export const Label = z.string().regex(/^[a-z0-9][a-z0-9._:-]{0,62}$/)

export const NewTask = z.strictObject({
  /** Idempotency key. Send your own to make a retried create safe. */
  id: z.uuid().optional(),
  kind: z.string().regex(/^[a-z][a-z0-9_.-]{0,62}$/),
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
}
