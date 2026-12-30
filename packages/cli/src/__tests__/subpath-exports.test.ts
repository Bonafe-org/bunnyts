import { expect, test } from "bun:test"
import { join, resolve } from "node:path"
import { Glob } from "bun"

const ROOT = resolve(import.meta.dir, "../../../..")

/**
 * A project that copies a component imports `@bunnyts/<name>/<sub>` through the `paths` alias
 * to `src/bunny/<name>/<sub>`, so the file has to be named after the subpath. Core's adapter
 * is the one exception, and predates this rule.
 */
const KNOWN = new Set(["@bunnyts/core ./bun"])

test("a package's subpath export is a file of the same name", async () => {
  const wrong: string[] = []
  for await (const file of new Glob("packages/*/package.json").scan(ROOT)) {
    const manifest = (await Bun.file(join(ROOT, file)).json()) as {
      name: string
      exports?: Record<string, string | { import?: string; default?: string }>
    }
    for (const [subpath, target] of Object.entries(manifest.exports ?? {})) {
      if (subpath === "." || subpath === "./package.json") continue
      if (KNOWN.has(`${manifest.name} ${subpath}`)) continue
      const path = typeof target === "string" ? target : (target.import ?? target.default)
      const name = subpath.slice(2)
      if (path !== `./src/${name}.ts` && path !== `./src/${name}/index.ts`) {
        wrong.push(`${manifest.name} ${subpath} -> ${path}`)
      }
    }
  }
  expect(wrong).toEqual([])
})
