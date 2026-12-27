/** Fails when the public API and `docs/api` disagree, so a change to it is always deliberate. */

import { describe, expect, test } from "bun:test"
import { apiSurface, brokenLines, committedSurface } from "../api-surface.ts"

describe("public API", () => {
  const surface = apiSurface()

  test.each([...surface.keys()])(
    "%s matches docs/api (else run `bun run api:update`)",
    async (name) => {
      const committed = await committedSurface(name)
      const current = surface.get(name) as string
      expect({
        changedOrRemoved: brokenLines(committed, current),
        added: brokenLines(current, committed),
      }).toEqual({ changedOrRemoved: [], added: [] })
    },
  )

  test("covers the exports apps start from", () => {
    const core = surface.get("core") as string
    for (const line of [
      "class Bunny.get",
      "function ok:",
      "function route.get:",
      "class BunnyError new",
    ]) {
      expect(core).toContain(line)
    }
    expect(surface.get("cli")).toContain("check --json")
  })

  test("reads the same on every machine", () => {
    for (const text of surface.values()) expect(text).not.toContain("import(")
  })
})
