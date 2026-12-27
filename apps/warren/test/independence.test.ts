import { expect, test } from "bun:test"
import { join } from "node:path"

// Warren must stay extractable: nothing in it may depend on the surrounding monorepo.
test("no @bunnyts/* import or dependency", async () => {
  const root = join(import.meta.dir, "..")
  const offenders: string[] = []
  for await (const file of new Bun.Glob("src/**/*.ts").scan(root)) {
    if ((await Bun.file(join(root, file)).text()).includes("@bunnyts/")) offenders.push(file)
  }
  const pkg = (await Bun.file(join(root, "package.json")).json()) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (dep.startsWith("@bunnyts/")) offenders.push(`package.json: ${dep}`)
  }
  expect(offenders).toEqual([])
})
