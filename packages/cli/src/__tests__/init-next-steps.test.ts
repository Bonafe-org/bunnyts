/** A `package.json` that `bunny init` didn't write may lack the CLI and the scripts. */

import { afterAll, expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const BIN = resolve(import.meta.dir, "../bin.ts")
const root = await mkdtemp(join(tmpdir(), "bunny-init-"))
afterAll(() => rm(root, { recursive: true, force: true }))

async function init(name: string, pkg?: object): Promise<{ steps: string; pkg: string }> {
  const dir = join(root, name)
  const path = join(dir, "package.json")
  if (pkg) await Bun.write(path, JSON.stringify(pkg))
  const out = Bun.spawnSync(
    [process.execPath, BIN, "init", "minimal", "--dir", dir, "--yes", "--no-install"],
    { env: { ...process.env, NO_COLOR: "1" } },
  )
  expect(out.exitCode).toBe(0)
  return { steps: out.stderr.toString() + out.stdout.toString(), pkg: await readFile(path, "utf8") }
}

test("a new project already has the CLI and the dev script", async () => {
  const { steps } = await init("new")
  expect(steps).not.toContain("bun add -d @bunnyts/cli")
  expect(steps).toContain("bun run dev")
})

test("an existing project is told to install the CLI, and keeps its package.json", async () => {
  const mine = { name: "mine", private: true }
  const { steps, pkg } = await init("existing", mine)
  expect(steps).toContain("bun add -d @bunnyts/cli")
  expect(steps.indexOf("bun add -d")).toBeLessThan(steps.indexOf("bunx bunny add"))
  expect(steps).not.toContain("bun run dev")
  expect(JSON.parse(pkg)).toEqual(mine)
})

test("an existing project with the CLI isn't told to install it", async () => {
  const { steps } = await init("has-cli", { devDependencies: { "@bunnyts/cli": "^0.1.0" } })
  expect(steps).not.toContain("bun add -d @bunnyts/cli")
})
