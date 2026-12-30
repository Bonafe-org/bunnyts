/** What a person may do to a running project from outside its tasks (ADR 0026). */
import { z } from "zod"

/** Long enough for an instruction, short enough to be read before it is acted on. */
export const MESSAGE_MAX_CHARS = 4000

/** Line breaks and tabs are text. Anything else below a space could redraw a terminal. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/

export const Recipient = z.discriminatedUnion("kind", [
  /** Everyone who reads the project. */
  z.strictObject({ kind: z.literal("project") }),
  /** One member: a person, an agent, a worker or a service. */
  z.strictObject({ kind: z.literal("actor"), actorId: z.uuid() }),
  /** Whoever works on one task. */
  z.strictObject({ kind: z.literal("task"), taskId: z.uuid() }),
])
export type Recipient = z.infer<typeof Recipient>

export const NewIntervention = z.strictObject({
  /** Idempotency key. Send your own to make a retried send safe. */
  id: z.uuid().optional(),
  kind: z.literal("message"),
  to: Recipient,
  text: z
    .string()
    .min(1)
    .max(MESSAGE_MAX_CHARS)
    .refine((text) => !CONTROL_CHARACTERS.test(text) && text.trim() !== ""),
})
export type NewIntervention = z.infer<typeof NewIntervention>

export const INTERVENTION_MESSAGE = "warren.intervention.message"

/** A message as it is stored in the event that records it. */
export interface Intervention {
  readonly id: string
  readonly kind: "message"
  readonly to: Recipient
  readonly text: string
  /** The person who sent it. Set from the token, never from the request. */
  readonly by: string
  readonly at: string
}
