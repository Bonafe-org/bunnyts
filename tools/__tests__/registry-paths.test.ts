/** Registry component paths are platform-independent data: always `/`-separated. */
import { describe, expect, test } from "bun:test"
import { buildAll, validate } from "../registry/build.ts"

describe("registry build", () => {
  test("emits forward-slash paths and resolvable subpaths on every platform", async () => {
    const components = await buildAll()
    const paths = components.flatMap((component) => component.files.map((file) => file.path))

    expect(paths.length).toBeGreaterThan(0)
    expect(paths.filter((path) => path.includes("\\"))).toEqual([])
    expect(validate(components).filter((issue) => issue.kind === "subpath-target")).toEqual([])
  })
})
