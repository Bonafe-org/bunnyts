import { z } from "zod"

export const ActorKind = z.enum(["human", "agent", "worker", "service"])
export type ActorKind = z.infer<typeof ActorKind>

export interface Actor {
  readonly id: string
  readonly kind: ActorKind
  readonly name: string
  readonly isAdmin: boolean
  /** The GitHub account this actor proved it holds a token of (ADR 0027). */
  readonly github?: { readonly login: string; readonly id: number }
  /** When the token used for this request stops working; null for one that does not expire. */
  readonly tokenExpiresAt?: Date | null
  /**
   * Set when the caller used an execution credential: the token of one lease. It reaches
   * only this project, and only what an execution needs (see `executionAllows`).
   */
  readonly execution?: { readonly leaseId: string; readonly projectId: string }
}

export const NewActor = z.strictObject({
  kind: ActorKind,
  name: z.string().regex(/^[a-z0-9][a-z0-9._-]{1,62}$/, "lowercase letters, digits, . _ -"),
})
export type NewActor = z.infer<typeof NewActor>

/**
 * A GitHub token, to prove which account the caller holds. It is checked once and not
 * stored. Any token of the account works; one with no permissions is enough.
 */
export const GithubProof = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_]{20,400}$/),
})

export const NewToken = z.strictObject({
  /** The token stops working after this long. Omit for a token that does not expire. */
  expiresInSeconds: z
    .number()
    .int()
    .min(60)
    .max(366 * 86_400)
    .optional(),
  /** Revoke every other token of the actor in the same step. Use it after a leak. */
  revokeOthers: z.boolean().default(false),
})
export type NewToken = z.infer<typeof NewToken>
