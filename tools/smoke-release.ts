#!/usr/bin/env bun
/**
 * Local pre-release smoke test.
 *
 * Packs `create-bunnyts` and `@bunnyts/cli` into temporary tarballs, installs
 * them into a throwaway directory, and runs the same scaffold-and-boot flow
 * the public install does:
 *
 *   1. `bun pm pack` both packages (uses the real `prepack` snapshot build).
 *   2. Spin up a tiny static-file http server pointing at a fake-npm dir
 *      that contains the freshly-packed tarballs, so `bun create` can
 *      resolve them without us touching the public registry.
 *   3. Run the equivalent of `bun create bunnyts smoke-app --template api`,
 *      verify the directory layout, boot `bunny dev` for ~5s.
 *
 * Run with:
 *
 *   bun run tools/smoke-release.ts
 *
 * Exits non-zero on any failure. Used as a release-gate before tagging.
 */

import { spawn } from "node:child_process"
import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

// Test the components in this checkout, not the ones on the live site.
process.env.BUNNY_REGISTRY_URL = "http://127.0.0.1:9"

const ROOT = resolve(import.meta.dir, "..")
const CLI_DIR = join(ROOT, "packages/cli")
const CREATE_DIR = join(ROOT, "packages/create-bunnyts")

async function pkgVersion(dir: string): Promise<string> {
  const raw = await readFile(join(dir, "package.json"), "utf8")
  const v = (JSON.parse(raw) as { version?: string }).version
  if (!v) throw new Error(`missing version in ${dir}/package.json`)
  return v
}

interface RunResult {
  readonly stdout: string
  readonly stderr: string
  readonly code: number
}

async function run(
  cmd: string,
  args: readonly string[],
  opts: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {},
): Promise<RunResult> {
  return await new Promise((res) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      env: { ...process.env, ...opts.env },
      stdio: ["ignore", "pipe", "pipe"],
    })
    let stdout = ""
    let stderr = ""
    child.stdout?.on("data", (b) => {
      stdout += b.toString()
    })
    child.stderr?.on("data", (b) => {
      stderr += b.toString()
    })
    const timer = opts.timeoutMs
      ? setTimeout(() => child.kill("SIGTERM"), opts.timeoutMs)
      : undefined
    child.on("exit", (code) => {
      if (timer) clearTimeout(timer)
      res({ stdout, stderr, code: code ?? 1 })
    })
  })
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p)
    return true
  } catch {
    return false
  }
}

async function step<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const start = Date.now()
  process.stdout.write(`→ ${label} … `)
  try {
    const out = await fn()
    process.stdout.write(`ok  (${Date.now() - start}ms)\n`)
    return out
  } catch (err) {
    process.stdout.write("FAIL\n")
    throw err
  }
}

async function main(): Promise<number> {
  const work = await mkdtemp(join(tmpdir(), "bunny-smoke-"))
  const tarballs = join(work, "tarballs")
  const target = join(work, "smoke-app")
  await mkdir(tarballs, { recursive: true })

  try {
    await step("pack create-bunnyts", async () => {
      const r = await run("bun", ["pm", "pack", "--destination", tarballs], {
        cwd: CREATE_DIR,
      })
      if (r.code !== 0) throw new Error(`pack create-bunnyts failed:\n${r.stderr}`)
    })

    await step("pack @bunnyts/cli (runs prepack snapshot build)", async () => {
      const r = await run("bun", ["pm", "pack", "--destination", tarballs], {
        cwd: CLI_DIR,
      })
      if (r.code !== 0) throw new Error(`pack @bunnyts/cli failed:\n${r.stderr}`)
    })

    const cliVersion = await pkgVersion(CLI_DIR)
    const createVersion = await pkgVersion(CREATE_DIR)
    const cliTgz = join(tarballs, `bunnyts-cli-${cliVersion}.tgz`)
    const createTgz = join(tarballs, `create-bunnyts-${createVersion}.tgz`)
    if (!(await pathExists(cliTgz))) throw new Error(`missing ${cliTgz}`)
    if (!(await pathExists(createTgz))) throw new Error(`missing ${createTgz}`)

    await step("scaffold smoke-app from local tarballs", async () => {
      // Bypass `bun create` (which insists on the public registry) and run the
      // CLI's `init` command directly out of the freshly-packed tarball — the
      // exact same code path `create-bunnyts` would invoke after npm propagation.
      // Pass `--no-install` first so we can point `@bunnyts/cli` at the local
      // tarball before running `bun install` (otherwise unreleased versions
      // wouldn't resolve on npm yet).
      await mkdir(target, { recursive: true })
      const r = await run(
        "bunx",
        [`--package=${cliTgz}`, "bunny", "init", "api", "--dir", target, "--no-install"],
        { cwd: work, timeoutMs: 60_000 },
      )
      if (r.code !== 0) {
        throw new Error(`init failed (code ${r.code}):\nSTDOUT:\n${r.stdout}\nSTDERR:\n${r.stderr}`)
      }
      const pkgPath = join(target, "package.json")
      const pkg = JSON.parse(await readFile(pkgPath, "utf8")) as {
        devDependencies?: Record<string, string>
      }
      pkg.devDependencies = { ...pkg.devDependencies, "@bunnyts/cli": `file:${cliTgz}` }
      await Bun.write(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`)

      const inst = await run("bun", ["install"], { cwd: target, timeoutMs: 60_000 })
      if (inst.code !== 0) {
        throw new Error(
          `bun install failed (code ${inst.code}):\nSTDOUT:\n${inst.stdout}\nSTDERR:\n${inst.stderr}`,
        )
      }
    })

    await step("verify expected layout", async () => {
      const expected = ["bunny.config.json", "bunny.lock.json", "tsconfig.json", "src/bunny/core"]
      for (const rel of expected) {
        if (!(await pathExists(join(target, rel)))) {
          throw new Error(`missing ${rel}`)
        }
      }
    })

    await step("typecheck + test scaffolded app", async () => {
      const check = await run("bun", ["check", "--no-script"], { cwd: target, timeoutMs: 30_000 })
      if (check.code !== 0) {
        throw new Error(
          `bun check failed (code ${check.code}):\nSTDOUT:\n${check.stdout}\nSTDERR:\n${check.stderr}`,
        )
      }
      const testRes = await run("bun", ["test"], { cwd: target, timeoutMs: 30_000 })
      if (testRes.code !== 0) {
        throw new Error(
          `bun test failed (code ${testRes.code}):\nSTDOUT:\n${testRes.stdout}\nSTDERR:\n${testRes.stderr}`,
        )
      }
    })

    await step("bunny check passes on a new app, and fails on an unsafe one", async () => {
      const check = () =>
        run("bunx", ["bunny", "check", "--json"], { cwd: target, timeoutMs: 60_000 })
      const clean = await check()
      if (clean.code !== 0) {
        throw new Error(
          `bunny check failed (code ${clean.code}):\n${clean.stdout}\n${clean.stderr}`,
        )
      }
      const unsafe = join(target, "src/unsafe.ts")
      await Bun.write(
        unsafe,
        `export const ip = (req: Request) => req.headers.get("x-forwarded-for")\n`,
      )
      const dirty = await check()
      await rm(unsafe)
      if (dirty.code !== 1 || !dirty.stdout.includes("bunny/client-ip")) {
        throw new Error(`bunny check missed src/unsafe.ts (code ${dirty.code}):\n${dirty.stdout}`)
      }
    })

    await step("bunny codemod loads its rule from the installed package", async () => {
      const legacy = join(target, "src/legacy.ts")
      await Bun.write(
        legacy,
        `import { Hyper } from "@hyper/core"\nexport const app = new Hyper()\n`,
      )
      const r = await run("bunx", ["bunny", "codemod", "hyper-to-bunny", "--force"], {
        cwd: target,
        timeoutMs: 30_000,
      })
      const after = await readFile(legacy, "utf8")
      await rm(legacy)
      if (r.code !== 0 || !after.includes("new Bunny()")) {
        throw new Error(`codemod failed (code ${r.code}):\n${r.stdout}\n${r.stderr}\n${after}`)
      }
    })

    await step("boot bun run dev and hit /health", async () => {
      const port = String(43000 + Math.floor(Math.random() * 1000))
      const child = spawn("bun", ["run", "dev"], {
        cwd: target,
        env: { ...process.env, PORT: port },
        stdio: ["ignore", "pipe", "pipe"],
      })
      let stdout = ""
      let stderr = ""
      child.stdout?.on("data", (b) => {
        stdout += b.toString()
      })
      child.stderr?.on("data", (b) => {
        stderr += b.toString()
      })
      try {
        let healthy = false
        for (let i = 0; i < 24; i++) {
          if (child.exitCode !== null) break
          try {
            const res = await fetch(`http://localhost:${port}/health`)
            if (res.ok) {
              healthy = true
              break
            }
          } catch {
            // Server still booting.
          }
          await Bun.sleep(250)
        }
        if (!healthy) {
          throw new Error(
            `dev server did not respond on /health (exit=${child.exitCode}):\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`,
          )
        }
      } finally {
        child.kill("SIGTERM")
      }
    })

    console.log(`\nsmoke ok — workdir: ${work}`)
    return 0
  } catch (err) {
    console.error(`\nsmoke failed: ${(err as Error).message}`)
    console.error(`workdir kept for inspection: ${work}`)
    return 1
  }
}

main().then((code) => process.exit(code))
