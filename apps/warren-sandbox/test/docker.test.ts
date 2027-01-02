/**
 * Real containers. Runs only with WARREN_TEST_DOCKER=1, a reachable engine and the
 * image below already pulled (`docker pull` it; nothing here pulls). The same tests run
 * again under gVisor with WARREN_TEST_GVISOR=1 and its runtime installed in the engine.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test"
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  containerName,
  type Engine,
  hasImage,
  hasIsolation,
  remove,
  run,
  sweep,
} from "../src/docker.ts"
import { type Isolation, loadPolicy, plan, type Policy } from "../src/policy.ts"
import { TEST_IMAGE } from "./image.ts"

setDefaultTimeout(120_000)

const ON = process.env["WARREN_TEST_DOCKER"] === "1"
const GVISOR = process.env["WARREN_TEST_GVISOR"] === "1"
const engine: Engine = { bin: "docker", owner: `test-${process.pid}` }
const id = () => Bun.randomUUIDv7()
const never = new AbortController().signal

async function containers(filter: string): Promise<string[]> {
  const p = Bun.spawn(["docker", "ps", "--all", "--format", "{{.Names}}", "--filter", filter], {
    stdout: "pipe",
  })
  return (await new Response(p.stdout).text()).split(/\s+/).filter(Boolean)
}

const KINDS: [Isolation, boolean][] = [
  ["container", ON],
  ["gvisor", ON && GVISOR],
]
for (const [isolation, on] of KINDS) {
  describe.skipIf(!on)(`sandbox containers, isolation ${isolation}`, () => {
    let policy: Policy
    let workspace: string
    const sh = (script: string, extra: Record<string, unknown> = {}) =>
      plan(policy, { profile: "shell", command: ["sh", "-c", script], ...extra })

    beforeAll(async () => {
      if (!(await hasImage(engine, TEST_IMAGE))) throw new Error(`pull ${TEST_IMAGE} first`)
      workspace = mkdtempSync(join(tmpdir(), "sbx-ws-"))
      writeFileSync(join(workspace, "hello.txt"), "from the host\n")
      // A temporary directory is private to its owner; the container's user is someone else.
      chmodSync(workspace, 0o755)
      chmodSync(join(workspace, "hello.txt"), 0o644)
      policy = loadPolicy({
        profiles: {
          shell: {
            image: TEST_IMAGE,
            isolation,
            workspace: "read-only",
            scratchMb: 8,
            limits: { timeoutMs: 20_000, memoryMb: 64, cpus: 1, pids: 32, outputBytes: 2000 },
          },
        },
        workspaceRoots: [workspace],
      })
    })
    afterAll(async () => {
      await sweep(engine)
    })

    test("a command runs and its output and exit code come back", async () => {
      const r = await run(engine, id(), sh("echo out; echo err >&2; exit 3"), never)
      expect(r).toMatchObject({
        outcome: "exited",
        exitCode: 3,
        stdout: "out\n",
        stderr: "err\n",
        truncated: false,
      })
    })

    test("standard input reaches the command", async () => {
      const r = await run(
        engine,
        id(),
        plan(policy, { profile: "shell", command: ["cat"], stdin: "typed in" }),
        never,
      )
      expect(r.stdout).toBe("typed in")
    })

    test("there is no network, not even loopback to the host", async () => {
      const r = await run(
        engine,
        id(),
        sh("ip -o link | grep -vc ' lo:' ; wget -q -T 3 -O- http://1.1.1.1 2>&1; echo rc=$?"),
        never,
      )
      expect(r.stdout.split("\n")[0]).toBe("0")
      expect(r.stdout).not.toContain("rc=0")
    })

    test("the root is read-only and only /tmp can be written, up to its size", async () => {
      const r = await run(
        engine,
        id(),
        sh(
          'awk \'$2=="/"{print "rootfs=" substr($4,1,2)}\' /proc/mounts; ' +
            "touch /etc/x 2>/dev/null; echo etc=$?; touch /x 2>/dev/null; echo root=$?; echo ok > /tmp/f; echo tmp=$?; " +
            "dd if=/dev/zero of=/tmp/big bs=1M count=32 2>/dev/null; echo big=$?",
        ),
        never,
      )
      // The mount itself is read-only: this holds for any user, not only this one.
      expect(r.stdout).toContain("rootfs=ro")
      expect(r.stdout).toContain("etc=1")
      expect(r.stdout).toContain("root=1")
      expect(r.stdout).toContain("tmp=0")
      expect(r.stdout).toContain("big=1")
    })

    test("it is not root, has no capabilities and cannot gain privileges", async () => {
      const r = await run(
        engine,
        id(),
        sh("id -u; grep -E 'CapEff|CapBnd|CapPrm|NoNewPrivs' /proc/self/status"),
        never,
      )
      expect(r.stdout.split("\n")[0]).toBe("65534")
      expect(r.stdout).toMatch(/CapEff:\s+0000000000000000/)
      expect(r.stdout).toMatch(/CapPrm:\s+0000000000000000/)
      // The bounding set: nothing it starts can ever hold a capability either.
      expect(r.stdout).toMatch(/CapBnd:\s+0000000000000000/)
      expect(r.stdout).toMatch(/NoNewPrivs:\s+1/)
    })

    test("nothing of the worker's environment is inside", async () => {
      process.env["SBX_SECRET_FOR_TEST"] = "wrn_do_not_leak_0123456789"
      try {
        const r = await run(engine, id(), sh("env"), never)
        expect(r.stdout).not.toContain("wrn_do_not_leak")
        expect(r.stdout).not.toMatch(/WARREN_|DOCKER_|USERPROFILE/)
      } finally {
        delete process.env["SBX_SECRET_FOR_TEST"]
      }
    })

    test("a workspace can be read and not written", async () => {
      const r = await run(
        engine,
        id(),
        sh(
          "cat hello.txt; echo x > new.txt 2>/dev/null; echo write=$?; rm hello.txt 2>/dev/null; echo rm=$?",
          { workspace },
        ),
        never,
      )
      expect(r.stdout).toContain("from the host")
      expect(r.stdout).toContain("write=1")
      expect(r.stdout).toContain("rm=1")
      expect(await Bun.file(join(workspace, "hello.txt")).text()).toBe("from the host\n")
    })

    test("a command that runs too long is killed and its container removed", async () => {
      const task = id()
      const r = await run(
        engine,
        task,
        sh("echo started; sleep 60", { limits: { timeoutMs: 1500 } }),
        never,
      )
      expect(r.outcome).toBe("timed_out")
      expect(r.exitCode).toBeNull()
      expect(r.stdout).toBe("started\n")
      expect(r.durationMs).toBeLessThan(15_000)
      expect(await containers(`name=${containerName(task)}`)).toEqual([])
    })

    test("cancelling kills the container", async () => {
      const task = id()
      const abort = new AbortController()
      setTimeout(() => abort.abort(), 1500)
      const r = await run(engine, task, sh("sleep 60"), abort.signal)
      expect(r.outcome).toBe("cancelled")
      expect(await containers(`name=${containerName(task)}`)).toEqual([])
    })

    test("a task cancelled before it starts runs nothing", async () => {
      const abort = new AbortController()
      abort.abort()
      const r = await run(engine, id(), sh("echo ran"), abort.signal)
      expect(r).toMatchObject({ outcome: "cancelled", stdout: "" })
    })

    test("memory beyond the limit ends the command, reported as such", async () => {
      const r = await run(
        engine,
        id(),
        sh("x=$(head -c 200000000 /dev/zero | tr '\\0' 'a'); echo ${#x}", {
          limits: { memoryMb: 16 },
        }),
        never,
      )
      expect(r.outcome).toBe("out_of_memory")
    })

    test("the process limit holds against a command that keeps starting more", async () => {
      const r = await run(
        engine,
        id(),
        sh("for i in $(seq 1 200); do sleep 4 & done; wait", {
          limits: { pids: 16, timeoutMs: 20_000 },
        }),
        never,
      )
      // The shell is refused a new process long before the 200th.
      expect(r.stderr).toMatch(/fork|Resource temporarily unavailable/i)
      expect(r.outcome).toBe("exited")
    })

    test("output beyond the limit is dropped and said to be", async () => {
      const r = await run(engine, id(), sh("head -c 100000 /dev/zero | tr '\\0' 'a'"), never)
      expect(r.stdout.length).toBe(2000)
      expect(r.truncated).toBe(true)
      expect(r.outcome).toBe("exited")
    })

    test("a second attempt at a task replaces the first one's container", async () => {
      const task = id()
      // As if an earlier attempt's worker had died with its container still running.
      const args = [
        "run",
        "--detach",
        "--name",
        containerName(task),
        "--label",
        `warren.sandbox.owner=${engine.owner}`,
        "--network",
        "none",
        TEST_IMAGE,
        "sleep",
        "300",
      ]
      await Bun.spawn(["docker", ...args], { stdout: "ignore", stderr: "ignore" }).exited
      expect(await containers(`name=${containerName(task)}`)).toHaveLength(1)
      const r = await run(engine, task, sh("echo second"), never)
      expect(r.stdout).toBe("second\n")
      expect(await containers(`name=${containerName(task)}`)).toEqual([])
    })

    test("the same task run twice leaves nothing behind either time", async () => {
      const task = id()
      const a = await run(engine, task, sh("echo once"), never)
      const b = await run(engine, task, sh("echo once"), never)
      expect(a.stdout).toBe(b.stdout)
      expect(await containers(`label=warren.sandbox.owner=${engine.owner}`)).toEqual([])
    })

    test("a sweep removes this worker's leftovers and nobody else's", async () => {
      const mine = `warren-sbx-${id()}`
      const theirs = `warren-sbx-${id()}`
      const start = (name: string, owner: string) =>
        Bun.spawn(
          [
            "docker",
            "run",
            "--detach",
            "--name",
            name,
            "--label",
            `warren.sandbox.owner=${owner}`,
            "--network",
            "none",
            TEST_IMAGE,
            "sleep",
            "300",
          ],
          { stdout: "ignore", stderr: "ignore" },
        ).exited
      await start(mine, engine.owner)
      await start(theirs, `${engine.owner}-other`)
      try {
        expect(await sweep(engine)).toBe(1)
        expect(await sweep(engine)).toBe(0)
        expect(await containers(`name=${mine}`)).toEqual([])
        expect(await containers(`name=${theirs}`)).toEqual([theirs])
      } finally {
        await remove(engine, theirs)
      }
    })

    test("an image that is not here is an engine error, and nothing is pulled", async () => {
      const missing = loadPolicy({
        profiles: {
          shell: {
            image: `alpine@sha256:${"0".repeat(64)}`,
            limits: { timeoutMs: 5000, memoryMb: 32, cpus: 1, pids: 8, outputBytes: 100 },
          },
        },
      })
      await expect(
        run(engine, id(), plan(missing, { profile: "shell", command: ["true"] }), never),
      ).rejects.toThrow(/did not run/)
    })
  })
}

describe.skipIf(!ON || !GVISOR)("a kernel of its own", () => {
  const under = (isolation: Isolation, script: string) =>
    run(
      engine,
      id(),
      plan(
        loadPolicy({
          profiles: {
            shell: {
              image: TEST_IMAGE,
              isolation,
              limits: { timeoutMs: 20_000, memoryMb: 128, cpus: 1, pids: 64, outputBytes: 4000 },
            },
          },
        }),
        { profile: "shell", command: ["sh", "-c", script] },
      ),
      never,
    )
  const host = async () => {
    const p = Bun.spawn(["docker", "info", "--format", "{{.KernelVersion}}"], { stdout: "pipe" })
    return (await new Response(p.stdout).text()).trim()
  }

  test("the command talks to gVisor's kernel, where a plain container talks to the host's", async () => {
    const version = "uname -r"
    const kernel = await host()
    expect((await under("container", version)).stdout.trim()).toBe(kernel)
    const inside = await under("gvisor", `${version}; dmesg`)
    expect(inside.stdout).not.toContain(kernel)
    expect(inside.stdout).toMatch(/gvisor/i)
  })

  test("what the host's kernel shows of itself is not there", async () => {
    const look =
      "cat /proc/modules /proc/cmdline; for f in /proc/kallsyms /proc/kcore; do [ -e $f ] && echo $f; done; echo end"
    // The plain container is the control: without it an empty answer would prove nothing.
    const plain = (await under("container", look)).stdout
    expect(plain).toContain("/proc/kallsyms")
    expect(plain).toMatch(/^\w+ \d+ \d+ /)
    const inside = (await under("gvisor", look)).stdout
    expect(inside).toMatch(/^BOOT_IMAGE=\S*gvisor[^\n]*\nend\n$/)
  })
})

describe.skipIf(!ON)("an engine without the runtime", () => {
  test("is noticed before work is taken", async () => {
    expect(await hasIsolation(engine, "container")).toBe(true)
    expect(await hasIsolation(engine, "gvisor")).toBe(GVISOR)
    expect(
      await hasIsolation({ ...engine, bin: "no-such-docker" }, "container").catch(() => false),
    ).toBe(false)
  })
  // Only an engine without gVisor can show this. CI has gVisor, and there no test may be skipped.
  if (!GVISOR)
    test("refuses the command instead of running it in a plain container", async () => {
      const p = plan(
        loadPolicy({
          profiles: {
            shell: {
              image: TEST_IMAGE,
              isolation: "gvisor",
              limits: { timeoutMs: 5000, memoryMb: 32, cpus: 1, pids: 8, outputBytes: 100 },
            },
          },
        }),
        { profile: "shell", command: ["echo", "ran"] },
      )
      await expect(run(engine, id(), p, never)).rejects.toThrow(/did not run/)
    })
})
