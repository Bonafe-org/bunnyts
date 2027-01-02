/** What the operator allows: which projects on this machine, and whether their files may change. */
import { realpathSync } from "node:fs"
import { isAbsolute } from "node:path"
import { z } from "zod"

const Root = z.strictObject({
  path: z.string().refine(isAbsolute, "must be an absolute path"),
  /** Absent: proposals are made and never written. */
  apply: z
    .strictObject({
      /** Program and arguments run in the project after a change. If it fails, the file is put back. */
      test: z.array(z.string().min(1)).min(1).optional(),
    })
    .optional(),
})
const Policy = z.strictObject({
  // Part of a Warren label, so it has to fit one.
  roots: z
    .record(z.string().regex(/^[a-z0-9][a-z0-9._-]{0,40}$/), Root)
    .refine((roots) => Object.keys(roots).length > 0, "needs at least one project")
    .refine((roots) => Object.keys(roots).length <= 30, "at most 30 projects"),
})
export type Policy = z.infer<typeof Policy>
export type RootPolicy = z.infer<typeof Root>

/** Throws on anything unknown, and on a project that is not there. */
export function loadPolicy(value: unknown): Policy {
  const policy = Policy.parse(value)
  for (const root of Object.values(policy.roots)) realpathSync(root.path)
  return policy
}

/** `akasha`, and one label for each project, so a task reaches a worker that has it. */
export function labelsOf(policy: Policy): string[] {
  return ["akasha", ...Object.keys(policy.roots).map(labelOf)]
}
export const labelOf = (root: string): string => `akasha:${root}`
