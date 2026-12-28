import { afterAll, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises"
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

test.each([
  ["my-app", "--template", "api"],
  ["api", "my-app"],
])("init %s %s refuses a folder name given without --dir", async (...args) => {
  const cwd = join(root, "refused")
  await mkdir(cwd, { recursive: true })
  const out = Bun.spawnSync(
    [process.execPath, BIN, "init", ...args.filter(Boolean), "--yes", "--no-install"],
    { cwd, env: { ...process.env, NO_COLOR: "1" } },
  )
  expect(out.exitCode).toBe(2)
  expect(out.stderr.toString()).toContain("--dir my-app")
  expect(await readdir(cwd)).toEqual([])
})

// A `package.json` that `bunny init` didn't write may lack the CLI and the scripts.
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
