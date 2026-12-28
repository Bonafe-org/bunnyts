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

// The core coordinates agents; it never runs one. Agent runtimes belong in adapters.
test("no agent framework in the core", async () => {
  const root = join(import.meta.dir, "..")
  const banned =
    /^(@langchain\/|langchain$|langsmith$|deepagents$|@openai\/agents|@anthropic-ai\/|@mastra\/|ai$|@ai-sdk\/)/
  const offenders: string[] = []
  const pkg = (await Bun.file(join(root, "package.json")).json()) as {
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }
  for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (banned.test(dep)) offenders.push(`package.json: ${dep}`)
  }
  const importRe = /from\s+"([^"]+)"|import\("([^"]+)"\)/g
  for await (const file of new Bun.Glob("src/**/*.ts").scan(root)) {
    const text = await Bun.file(join(root, file)).text()
    for (const m of text.matchAll(importRe)) {
      const spec = (m[1] ?? m[2])!
      if (banned.test(spec)) offenders.push(`${file}: ${spec}`)
    }
  }
  expect(offenders).toEqual([])
})
