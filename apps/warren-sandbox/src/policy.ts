/**
 * What a sandboxed execution may do (ADR 0025). The operator writes the policy; a task
 * picks a profile from it and may lower its limits, never raise them.
 */
import { realpathSync } from "node:fs"
import { isAbsolute, relative, resolve, sep } from "node:path"
import { z } from "zod"

/** Task kind this worker handles. */
export const SANDBOX_KIND = "sandbox.exec"

const LimitsShape = {
  timeoutMs: z.number().int().min(100).max(3_600_000),
  memoryMb: z.number().int().min(16).max(65_536),
  cpus: z.number().min(0.1).max(64),
  pids: z.number().int().min(1).max(4096),
  /** Kept from each of standard output and standard error. A task result is one frame. */
  outputBytes: z
    .number()
    .int()
    .min(0)
    .max(64 * 1024),
}
export const Limits = z.strictObject(LimitsShape)
export type Limits = z.infer<typeof Limits>

const ProfileName = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,40}$/)

/**
 * What stands between a command and the host's kernel (ADR 0030). `container`: nothing but
 * the container's restrictions, for code the operator would run anyway. `gvisor`: a kernel
 * of its own in user space, for code nobody vouches for.
 */
export const Isolation = z.enum(["container", "gvisor"])
export type Isolation = z.infer<typeof Isolation>

const Profile = z.strictObject({
  isolation: Isolation.default("container"),
  /** Pinned by digest, so the same name can never start a different image. */
  image: z
    .string()
    .regex(/^[a-z0-9][a-z0-9._/:-]*@sha256:[0-9a-f]{64}$/, "pin the image by digest"),
  /** First word of the command. Omit to allow any program in the image. */
  programs: z.array(z.string().min(1).max(200)).min(1).max(64).optional(),
  /** Whether a task may see a directory of the host, read-only, at /workspace. */
  workspace: z.enum(["none", "read-only"]).default("none"),
  /** Size of the only writable place, /tmp, held in memory and gone with the container. */
  scratchMb: z.number().int().min(1).max(4096).default(64),
  /** `uid:gid` inside the container. Never 0. */
  user: z
    .string()
    .regex(/^[1-9]\d{0,9}:[1-9]\d{0,9}$/, "a non-root uid:gid")
    .default("65534:65534"),
  limits: Limits,
})
export type Profile = z.infer<typeof Profile>

export const Policy = z.strictObject({
  profiles: z.record(ProfileName, Profile).refine((p) => Object.keys(p).length > 0, "no profiles"),
  /** Host directories a task may ask to see. A workspace must be one of them or below. */
  workspaceRoots: z.array(z.string().min(1)).max(32).default([]),
})
export type Policy = z.infer<typeof Policy>

export const ExecInput = z.strictObject({
  profile: ProfileName,
  command: z.array(z.string().max(4096)).min(1).max(64),
  stdin: z
    .string()
    .max(64 * 1024)
    .optional(),
  /** Host directory to show read-only at /workspace. */
  workspace: z.string().min(1).max(1024).optional(),
  limits: z.strictObject(LimitsShape).partial().optional(),
})
export type ExecInput = z.infer<typeof ExecInput>

/** Everything decided before a container starts. Nothing in it came unchecked from a task. */
export interface Plan {
  readonly profile: string
  readonly isolation: Isolation
  readonly image: string
  readonly command: readonly string[]
  readonly stdin: string
  /** Resolved host directory, or null for no workspace. */
  readonly workspace: string | null
  readonly scratchMb: number
  readonly user: string
  readonly limits: Limits
}

/** A request the policy does not allow. Retrying it cannot help. */
export class Denied extends Error {}

export function loadPolicy(json: unknown): Policy {
  const parsed = Policy.safeParse(json)
  if (!parsed.success) throw new Error(`invalid sandbox policy: ${z.prettifyError(parsed.error)}`)
  const policy = parsed.data
  // Resolved once, through links, so a later check compares real locations.
  const roots = policy.workspaceRoots.map((root) => {
    if (!isAbsolute(root)) throw new Error(`workspace root is not absolute: ${root}`)
    return realpathSync(root)
  })
  return { ...policy, workspaceRoots: roots }
}

function inside(root: string, path: string): boolean {
  const rel = relative(root, path)
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel))
}

/** Turns a task's input into a plan, or says why the policy refuses it. */
export function plan(policy: Policy, input: unknown): Plan {
  const parsed = ExecInput.safeParse(input)
  if (!parsed.success) throw new Denied(`invalid input: ${z.prettifyError(parsed.error)}`)
  const request = parsed.data
  const profile = Object.hasOwn(policy.profiles, request.profile)
    ? policy.profiles[request.profile]
    : undefined
  if (profile === undefined) throw new Denied(`no profile named ${request.profile}`)

  const program = request.command[0]!
  if (program === "") throw new Denied("the command has no program")
  if (profile.programs !== undefined && !profile.programs.includes(program)) {
    throw new Denied(`profile ${request.profile} does not allow the program ${program}`)
  }

  let workspace: string | null = null
  if (request.workspace !== undefined) {
    if (profile.workspace === "none") {
      throw new Denied(`profile ${request.profile} does not allow a workspace`)
    }
    let real: string
    try {
      real = realpathSync(resolve(request.workspace))
    } catch {
      throw new Denied("the workspace does not exist")
    }
    if (!policy.workspaceRoots.some((root) => inside(root, real))) {
      throw new Denied("the workspace is outside the allowed directories")
    }
    // The path becomes one field of a comma-separated mount option.
    if (/[,\n\r"]/.test(real))
      throw new Denied("the workspace path has a character a mount cannot carry")
    workspace = real
  }

  const ask = request.limits ?? {}
  const ceiling = profile.limits
  const limits: Limits = {
    timeoutMs: Math.min(ceiling.timeoutMs, ask.timeoutMs ?? ceiling.timeoutMs),
    memoryMb: Math.min(ceiling.memoryMb, ask.memoryMb ?? ceiling.memoryMb),
    cpus: Math.min(ceiling.cpus, ask.cpus ?? ceiling.cpus),
    pids: Math.min(ceiling.pids, ask.pids ?? ceiling.pids),
    outputBytes: Math.min(ceiling.outputBytes, ask.outputBytes ?? ceiling.outputBytes),
  }
  return {
    profile: request.profile,
    isolation: profile.isolation,
    image: profile.image,
    command: request.command,
    stdin: request.stdin ?? "",
    workspace,
    scratchMb: profile.scratchMb,
    user: profile.user,
    limits,
  }
}
