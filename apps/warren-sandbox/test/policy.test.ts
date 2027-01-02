import { describe, expect, test } from "bun:test"
import { mkdtempSync, mkdirSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { containerName, runArgs, hasStarted } from "../src/docker.ts"
import { sandboxLabels } from "../src/handler.ts"
import { Denied, loadPolicy, plan } from "../src/policy.ts"

const IMAGE = `alpine@sha256:${"a".repeat(64)}`
const LIMITS = { timeoutMs: 5000, memoryMb: 128, cpus: 1, pids: 64, outputBytes: 4096 }
const root = mkdtempSync(join(tmpdir(), "sbx-policy-"))
mkdirSync(join(root, "repo"))
const outside = mkdtempSync(join(tmpdir(), "sbx-outside-"))

const policy = loadPolicy({
  profiles: {
    tools: { image: IMAGE, programs: ["echo", "cat"], limits: LIMITS },
    repo: { image: IMAGE, workspace: "read-only", limits: LIMITS },
  },
  workspaceRoots: [root],
})

describe("sandbox policy", () => {
  test("an image must be pinned by digest", () => {
    expect(() => loadPolicy({ profiles: { a: { image: "alpine:3", limits: LIMITS } } })).toThrow(
      /digest/,
    )
  })

  test("a policy needs a profile, known fields only, and never root", () => {
    expect(() => loadPolicy({ profiles: {} })).toThrow()
    expect(() =>
      loadPolicy({ profiles: { a: { image: IMAGE, limits: LIMITS, network: "host" } } }),
    ).toThrow()
    expect(() =>
      loadPolicy({ profiles: { a: { image: IMAGE, limits: LIMITS, user: "0:0" } } }),
    ).toThrow()
    expect(() =>
      loadPolicy({ profiles: { a: { image: IMAGE, limits: LIMITS, privileged: true } } }),
    ).toThrow()
  })

  test("a workspace root must be absolute and exist", () => {
    const one = { profiles: { a: { image: IMAGE, limits: LIMITS } } }
    expect(() => loadPolicy({ ...one, workspaceRoots: ["relative"] })).toThrow(/absolute/)
    expect(() => loadPolicy({ ...one, workspaceRoots: [join(root, "missing")] })).toThrow()
  })

  test("a request names a profile that exists", () => {
    expect(() => plan(policy, { profile: "nope", command: ["echo"] })).toThrow(Denied)
    expect(() => plan(policy, { profile: "__proto__", command: ["echo"] })).toThrow(Denied)
    expect(() => plan(policy, { profile: "constructor", command: ["echo"] })).toThrow(Denied)
  })

  test("only listed programs run, and unknown fields are refused", () => {
    expect(plan(policy, { profile: "tools", command: ["echo", "hi"] }).command).toEqual([
      "echo",
      "hi",
    ])
    expect(() => plan(policy, { profile: "tools", command: ["sh", "-c", "echo"] })).toThrow(
      /does not allow/,
    )
    expect(() => plan(policy, { profile: "tools", command: [] })).toThrow(Denied)
    expect(() => plan(policy, { profile: "tools", command: [""] })).toThrow(Denied)
    expect(() => plan(policy, { profile: "tools", command: ["echo"], image: "evil" })).toThrow(
      Denied,
    )
    expect(() => plan(policy, { profile: "tools", command: ["echo"], network: "host" })).toThrow(
      Denied,
    )
  })

  test("a task lowers limits and cannot raise them", () => {
    const lower = plan(policy, {
      profile: "tools",
      command: ["echo"],
      limits: { timeoutMs: 1000, memoryMb: 32 },
    })
    expect(lower.limits).toEqual({ ...LIMITS, timeoutMs: 1000, memoryMb: 32 })
    const higher = plan(policy, {
      profile: "tools",
      command: ["echo"],
      limits: { timeoutMs: 999_999, memoryMb: 4096, cpus: 8, pids: 999, outputBytes: 60_000 },
    })
    expect(higher.limits).toEqual(LIMITS)
  })

  test("a workspace needs a profile that allows one and a directory under an allowed root", () => {
    expect(() =>
      plan(policy, { profile: "tools", command: ["echo"], workspace: join(root, "repo") }),
    ).toThrow(/does not allow a workspace/)
    expect(
      plan(policy, { profile: "repo", command: ["ls"], workspace: join(root, "repo") }).workspace,
    ).toContain("repo")
    expect(() => plan(policy, { profile: "repo", command: ["ls"], workspace: outside })).toThrow(
      /outside/,
    )
    expect(() =>
      plan(policy, { profile: "repo", command: ["ls"], workspace: join(root, "repo", "..", "..") }),
    ).toThrow(/outside/)
    expect(() =>
      plan(policy, { profile: "repo", command: ["ls"], workspace: join(root, "missing") }),
    ).toThrow(/does not exist/)
  })

  test("a link out of an allowed root is followed before the check", () => {
    try {
      symlinkSync(outside, join(root, "escape"), "junction")
    } catch {
      return // links not permitted here
    }
    expect(() =>
      plan(policy, { profile: "repo", command: ["ls"], workspace: join(root, "escape") }),
    ).toThrow(/outside/)
  })

  test("the container is asked for with every restriction, and the command comes last", () => {
    const p = plan(policy, {
      profile: "repo",
      command: ["ls", "--privileged"],
      workspace: join(root, "repo"),
    })
    const args = runArgs(
      { bin: "docker", owner: "test" },
      containerName("0198a1b2-0000-7000-8000-000000000001"),
      p,
    )
    const flat = args.join(" ")
    for (const needed of [
      "--network none",
      "--read-only",
      "--cap-drop ALL",
      "--security-opt no-new-privileges",
      "--pull never",
      "--user 65534:65534",
      "--memory 128m",
      "--memory-swap 128m",
      "--pids-limit 64",
      "--cpus 1",
      "target=/workspace,readonly",
    ]) {
      expect(flat).toContain(needed)
    }
    // What the task sent sits after the image, where docker reads no options.
    expect(args.indexOf(IMAGE)).toBe(args.length - 3)
    expect(args.slice(0, args.indexOf(IMAGE))).not.toContain("--privileged")
    expect(flat).not.toMatch(/--volume|-v |--env-file|--device|--add-host|--publish/)
  })

  test("the runtime is always named, and gVisor gets a process limit of its own", () => {
    const limits = { timeoutMs: 1000, memoryMb: 64, cpus: 1, pids: 10, outputBytes: 10 }
    const args = (isolation?: string) => {
      const profile = { image: IMAGE, limits, ...(isolation !== undefined && { isolation }) }
      const p = plan(loadPolicy({ profiles: { a: profile } }), { profile: "a", command: ["x"] })
      const name = containerName("0198a1b2-0000-7000-8000-000000000001")
      return runArgs({ bin: "docker", owner: "test" }, name, p).join(" ")
    }
    expect(args()).toContain("--runtime runc ")
    expect(args()).toContain("--pids-limit 10 ")
    expect(args()).not.toContain("nproc")
    expect(args("gvisor")).toContain("--runtime runsc ")
    expect(args("gvisor")).toContain("--ulimit nproc=10:10 ")
    expect(() => args("none")).toThrow(/isolation/)
  })

  test("a container that was created and never ran did not run a command", () => {
    // What the engine reports when gVisor's sandbox dies while starting, with exit code 2.
    expect(hasStarted("0001-01-01T00:00:00Z")).toBe(false)
    expect(hasStarted(undefined)).toBe(false)
    expect(hasStarted("2027-01-01T13:13:44.185365628Z")).toBe(true)
  })

  test("a task cannot choose its isolation", () => {
    expect(() =>
      plan(policy, { profile: "tools", command: ["x"], isolation: "container" }),
    ).toThrow(Denied)
  })

  test("a container name comes only from a task id", () => {
    expect(() => containerName("x; rm -rf /")).toThrow()
    expect(containerName("0198a1b2-0000-7000-8000-000000000001")).toBe(
      "warren-sbx-0198a1b2-0000-7000-8000-000000000001",
    )
  })

  test("a worker advertises its profiles as labels", () => {
    expect(sandboxLabels(policy)).toEqual(["sandbox", "sandbox:tools", "sandbox:repo"])
  })
})
