import { afterAll, afterEach, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { loadApp } from "../load-app.ts"

const CORE = JSON.stringify(resolve(import.meta.dir, "../../../core/src/index.ts"))
const root = await mkdtemp(join(tmpdir(), "bunny-load-app-"))
afterAll(() => rm(root, { recursive: true, force: true }))

const before = process.env.BUNNY_SKIP_LISTEN
afterEach(() => {
  if (before === undefined) delete process.env.BUNNY_SKIP_LISTEN
  else process.env.BUNNY_SKIP_LISTEN = before
})

async function entry(name: string, source: string): Promise<string> {
  const path = join(root, name)
  await Bun.write(path, source)
  return path
}

test("loadApp skips listen() during the import and leaves the environment as it was", async () => {
  delete process.env.BUNNY_SKIP_LISTEN
  const path = await entry(
    "listens.ts",
    `import { Bunny } from ${CORE}
export const seen = process.env.BUNNY_SKIP_LISTEN
export default new Bunny().get("/", () => "hi").listen(0)
`,
  )

  const loaded = await loadApp(path)

  expect(loaded?.routeList).toHaveLength(1)
  expect(((await import(path)) as { seen?: string }).seen).toBe("1")
  // Left set, it reaches the `bun test` child that `bunny test` starts.
  expect(process.env.BUNNY_SKIP_LISTEN).toBeUndefined()
})

test("loadApp restores the environment when the entry throws", async () => {
  process.env.BUNNY_SKIP_LISTEN = "mine"
  const path = await entry("throws.ts", `throw new Error("boom")\n`)

  await expect(loadApp(path)).rejects.toThrow("boom")
  expect(process.env.BUNNY_SKIP_LISTEN).toBe("mine")
})
