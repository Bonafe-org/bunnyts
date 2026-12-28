import { z } from "zod"

export const Role = z.enum(["owner", "member", "reader"])
export type Role = z.infer<typeof Role>

export interface Project {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly createdBy: string
  readonly createdAt: string
}

export const NewProject = z.strictObject({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/, "lowercase letters, digits and -"),
  name: z.string().min(1).max(200),
})
export type NewProject = z.infer<typeof NewProject>

export const SetMember = z.strictObject({ role: Role })

/** Roles allowed to append events. Readers can only read. */
export function canWrite(role: Role): boolean {
  return role === "owner" || role === "member"
}
