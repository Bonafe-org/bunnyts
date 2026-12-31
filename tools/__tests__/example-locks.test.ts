/**
 * The examples' committed `bunny.lock.json` must be what installing from this checkout
 * writes. When one is stale, the root `postinstall` rewrites it and every fresh clone
 * starts with a modified tree.
 */
import { expect, test } from "bun:test"
import { cp, mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const ROOT = resolve(import.meta.dir, "../..")
const EXAMPLES = join(ROOT, "apps/examples")
const CLI = join(ROOT, "packages/cli/src/bin.ts")

/** A lockfile without its install times, which every install stamps anew. */
const withoutTimes = (text: string): unknown =>
  JSON.parse(
    JSON.stringify(JSON.parse(text), (key, value) => (key === "installedAt" ? undefined : value)),
  )

const examples = (await readdir(EXAMPLES, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
const locked: string[] = []
for (const name of examples) {
  if (await Bun.file(join(EXAMPLES, name, "bunny.lock.json")).exists()) locked.push(name)
}

test("some example has a lockfile to check", () => {
  expect(locked.length).toBeGreaterThan(0)
})

test.each(locked)(
  "apps/examples/%s: the lockfile is what this checkout installs",
  async (name) => {
    const committed = await Bun.file(join(EXAMPLES, name, "bunny.lock.json")).text()
    const components = Object.keys(
      (JSON.parse(committed) as { components?: object }).components ?? {},
    )
    const work = await mkdtemp(join(tmpdir(), "bunny-example-lock-"))
    try {
      for (const file of [
        "bunny.config.json",
        "bunny.lock.json",
        "package.json",
        "tsconfig.json",
      ]) {
        const from = join(EXAMPLES, name, file)
        if (await Bun.file(from).exists()) await cp(from, join(work, file))
      }
      const add = Bun.spawn([process.execPath, CLI, "add", ...components, "--offline"], {
        cwd: work,
        stdout: "pipe",
        stderr: "pipe",
      })
      const [output, errors] = await Promise.all([
        new Response(add.stdout).text(),
        new Response(add.stderr).text(),
      ])
      expect({ code: await add.exited, output: (output + errors).slice(-400) }).toMatchObject({
        code: 0,
      })
      const installed = await Bun.file(join(work, "bunny.lock.json")).text()
      // Stale? Run `bun install` on a fresh clone (or delete the example's `src/bunny`
      // and run `bun run bootstrap:examples`) and commit the lockfile it writes.
      expect(withoutTimes(installed)).toEqual(withoutTimes(committed))
    } finally {
      await rm(work, { recursive: true, force: true })
    }
  },
  60_000,
)
