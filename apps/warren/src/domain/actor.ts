import { z } from "zod"

export const ActorKind = z.enum(["human", "agent", "worker", "service"])
export type ActorKind = z.infer<typeof ActorKind>

export interface Actor {
  readonly id: string
  readonly kind: ActorKind
  readonly name: string
  readonly isAdmin: boolean
}

export const NewActor = z.strictObject({
  kind: ActorKind,
  name: z.string().regex(/^[a-z0-9][a-z0-9._-]{1,62}$/, "lowercase letters, digits, . _ -"),
})
export type NewActor = z.infer<typeof NewActor>
