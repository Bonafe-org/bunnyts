import { describe, expect, test } from "bun:test"
import { join, resolve } from "node:path"
import { VERSION as CREATE_SHORT_VERSION } from "../../packages/create-bunny/src/index.ts"
import { VERSION as CREATE_VERSION } from "../../packages/create-bunnyts/src/index.ts"
import { VERSION as CORE_VERSION } from "../../packages/core/src/index.ts"

const ROOT = resolve(import.meta.dir, "../..")

async function versionOf(path: string): Promise<string> {
  return ((await Bun.file(join(ROOT, path)).json()) as { version: string }).version
}

describe("versions", () => {
  test("constants in source match their package.json", async () => {
    expect(CORE_VERSION).toBe(await versionOf("packages/core/package.json"))
    expect(CREATE_VERSION).toBe(await versionOf("packages/create-bunnyts/package.json"))
    expect(CREATE_SHORT_VERSION).toBe(await versionOf("packages/create-bunny/package.json"))

    // Printed when the CLI can't read its package.json (a standalone binary).
    const source = await Bun.file(join(ROOT, "packages/cli/src/commands/version.ts")).text()
    const fallback = source.match(/return "(\d+\.\d+\.\d+)"/)?.[1]
    expect(fallback).toBe(await versionOf("packages/cli/package.json"))
  })

  test("the scaffolders and the CLI they run are released together", async () => {
    const cli = await versionOf("packages/cli/package.json")
    expect(await versionOf("packages/create-bunnyts/package.json")).toBe(cli)
    expect(await versionOf("packages/create-bunny/package.json")).toBe(cli)
  })

  test("nothing claims a stable major before ADR 0004's conditions for 1.0 are met", async () => {
    const paths = [
      ...new Bun.Glob("packages/*/package.json").scanSync(ROOT),
      "packages/cli/registry-sources/agent-rules/manifest.json",
    ]
    expect(paths.length).toBeGreaterThan(50)
    for (const path of paths) {
      expect({ path, major: Number((await versionOf(path)).split(".")[0]) }).toEqual({
        path,
        major: 0,
      })
    }
  })
})
