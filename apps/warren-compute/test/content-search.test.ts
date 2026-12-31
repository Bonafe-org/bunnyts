/** The content searcher for context selection: what it matches, counts and refuses. */
import { describe, expect, test } from "bun:test"
import { contentSearch } from "../src/content-search.ts"
import { failureOf, registryFor, workspace, writeFiles } from "./helpers.ts"

const FILES = {
  "src/scheduler.ts": "// Calls are paced here.\n// Pacing waits.\nconst pace = 1\nlet PACED = 2\n",
  "src/other.ts": "const spaced = 1 // not a word that starts with it\n",
  "docs/notes.md": "The request is paced.\n",
}

describe("contentSearch", () => {
  test("lists files with the word at the start of a word, whatever the case", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, FILES)
    const search = contentSearch({ registry: await registryFor(ws.root), root: ws.root })
    const found = await search("pace")
    expect(found.tooMany).toBe(false)
    expect([...found.files].sort((a, b) => (a.path < b.path ? -1 : 1))).toEqual([
      { path: "docs/notes.md", lines: 1 },
      // Four lines match; three are counted.
      { path: "src/scheduler.ts", lines: 3 },
    ])
    expect(await search("absent")).toEqual({ files: [], tooMany: false })
  })

  test("a word in more files than the limit is too many, and lists none", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, FILES)
    const registry = await registryFor(ws.root)
    expect(await contentSearch({ registry, root: ws.root, maxFiles: 1 })("pace")).toEqual({
      files: [],
      tooMany: true,
    })
    expect((await contentSearch({ registry, root: ws.root, maxFiles: 2 })("pace")).tooMany).toBe(
      false,
    )
  })

  test("anything that is not a plain word is not searched for", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, { "a.ts": "a.*b (x) [y] sub-app\n" })
    const search = contentSearch({ registry: await registryFor(ws.root), root: ws.root })
    for (const word of [".*", "(x)", "a|b", "[y]", "", "a b", "x".repeat(65)]) {
      expect(await search(word)).toEqual({ files: [], tooMany: false })
    }
    expect((await search("sub-app")).files).toEqual([{ path: "a.ts", lines: 1 }])
  })

  test("a root the registry may not read is refused", async () => {
    await using allowed = await workspace()
    await using other = await workspace()
    await writeFiles(other.root, { "a.ts": "paced\n" })
    const search = contentSearch({ registry: await registryFor(allowed.root), root: other.root })
    expect((await failureOf(search("paced"))).code).toBe("invalid_input")
  })
})
