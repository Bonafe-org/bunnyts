import { z } from "zod"

export const Role = z.enum(["owner", "member", "reader"])
export type Role = z.infer<typeof Role>

export interface Project {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly createdBy: string
  readonly createdAt: string
  /** The GitHub repository the project is about, as `owner/name`. */
  readonly repository: string | null
}

/** `owner/name` on github.com, or null to clear it. */
export const SetRepository = z.strictObject({
  repository: z
    .string()
    .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9._-]{1,100}$/)
    .refine((v) => !v.endsWith("/.") && !v.endsWith("/.."), "not a repository name")
    .nullable(),
})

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
