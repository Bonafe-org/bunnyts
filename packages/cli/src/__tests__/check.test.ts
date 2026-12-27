/** Runs `bunny check` through the real binary on a small project. */

import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import plugin from "../../../lint/src/index.ts"
import { LINT_RULES, lintBunfig } from "../config/index.ts"
import { TEMPLATES } from "../templates.ts"

const BIN = resolve(import.meta.dir, "../bin.ts")

interface Report {
  readonly ok: boolean
  readonly steps: readonly {
    readonly id: string
    readonly status: string
    readonly exitCode: number | null
    readonly output: string
  }[]
}

let dir = ""

async function check(...args: string[]): Promise<{ code: number; report: Report }> {
  // Doctor needs an installed project; the release smoke test covers it.
  const proc = Bun.spawn([process.execPath, BIN, "check", "--json", ...args], {
    cwd: dir,
    stdout: "pipe",
    stderr: "ignore",
  })
  const [out, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited])
  return { code, report: JSON.parse(out) as Report }
}

const statuses = (report: Report) =>
  Object.fromEntries(report.steps.map((step) => [step.id, step.status]))

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "bunny-check-"))
  await Bun.write(
    join(dir, "package.json"),
    `{\n  "name": "check-fixture",\n  "type": "module"\n}\n`,
  )
  await Bun.write(
    join(dir, "tsconfig.json"),
    `{\n  "compilerOptions": { "strict": true, "noEmit": true, "types": [] },\n  "include": ["lib"]\n}\n`,
  )
  await Bun.write(join(dir, "lib/sum.ts"), "export const sum = (a: number, b: number) => a + b\n")
  await Bun.write(join(dir, "bunfig.toml"), "[fmt]\nsemi = false\n")
})
afterAll(() => rm(dir, { recursive: true, force: true }))

describe("bunny check", () => {
  test("passes a clean project, and skips security when there is no app", async () => {
    const { code, report } = await check("--skip", "doctor")
    expect(report.steps.map((step) => step.output).join("")).toBe("")
    expect(statuses(report)).toEqual({
      lint: "pass",
      format: "pass",
      types: "pass",
      security: "skipped",
      doctor: "skipped",
    })
    expect({ code, ok: report.ok }).toEqual({ code: 0, ok: true })
  })

  test("reports each failing step with its output", async () => {
    const file = join(dir, "lib/bad.ts")
    await Bun.write(file, `export const n: number = "one";\n`)
    try {
      const { code, report } = await check("--skip", "doctor")
      expect({ code, ok: report.ok }).toEqual({ code: 1, ok: false })
      expect(statuses(report)).toMatchObject({ lint: "pass", format: "fail", types: "fail" })
      expect(report.steps.find((step) => step.id === "types")?.output).toContain("TS2322")
    } finally {
      await rm(file)
    }
  })

  test("--fix formats before checking", async () => {
    const file = join(dir, "lib/unformatted.ts")
    await Bun.write(file, "export const one   = 1;\n")
    try {
      expect((await check("--skip", "doctor", "--fix")).code).toBe(0)
      expect(await readFile(file, "utf8")).toBe("export const one = 1\n")
    } finally {
      await rm(file)
    }
  })

  test("a named entry that doesn't exist fails instead of being skipped", async () => {
    const { code, report } = await check("src/missing.ts", "--skip", "doctor")
    expect(code).toBe(1)
    expect(statuses(report).security).toBe("fail")
  })

  test("rejects an unknown step", async () => {
    expect((await check("--skip", "lnt")).code).toBe(2)
  })
})

describe("init templates", () => {
  // The app name is written into the source, so line breaks can depend on its length.
  test.each(["a", "a-rather-long-name-for-a-bunny-app"])(
    "are formatted when named %s",
    async (name) => {
      const app = join(dir, "formatted", name)
      for (const template of Object.values(TEMPLATES)) {
        for (const [path, contents] of Object.entries(template.files)) {
          await Bun.write(
            join(app, template.name, path),
            contents.replaceAll("my-bunny-app", name).replaceAll("__BUNNY_CLI_VERSION__", "0.1.0"),
          )
        }
      }
      await Bun.write(join(app, "bunfig.toml"), lintBunfig("src/bunny"))
      const proc = Bun.spawnSync([process.execPath, "fmt", "--no-script", "--check"], { cwd: app })
      expect(`${proc.stdout}${proc.stderr}`).not.toContain("needs formatting")
      expect(proc.exitCode).toBe(0)
    },
  )
})

describe("bunfig written by init", () => {
  test("turns on every rule of the lint component that needs no options", () => {
    const rules = Object.entries(plugin.rules).filter(([, rule]) => rule.meta.schema.length === 0)
    expect([...LINT_RULES].sort() as string[]).toEqual(rules.map(([name]) => name).sort())
  })

  test("follows the base directory", () => {
    const config = Bun.TOML.parse(lintBunfig("./lib\\bunny/")) as {
      lint: { plugins: string[]; ignorePatterns: string[] }
    }
    expect(config.lint.plugins).toEqual(["./lib/bunny/lint/index.ts"])
    expect(config.lint.ignorePatterns).toEqual(["lib/bunny"])
  })
})
