/** `code.search` on the TypeScript backend: modes, limits and what is left unread. */
import { describe, expect, test } from "bun:test"
import {
  computeRequest,
  failureOf,
  live,
  registryFor,
  repository,
  run,
  workspace,
  writeFiles,
} from "./helpers.ts"

interface Found {
  matches: { path: string; line: number; column: number; preview: string }[]
  filesSearched: number
  filesSkipped: number
}

const search = async (
  root: string,
  input: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Promise<{ output: Found; truncated: boolean }> => {
  const result = await run(root, "code.search", input, extra)
  return { output: result.output as unknown as Found, truncated: result.truncated }
}

const SOURCES = {
  "src/a.ts": "const alpha = 1\r\nconst Alpha = 2\r\n// alpha and alpha\r\n",
  "src/b.ts": "export function beta(alpha: number) {\n  return alpha + 1\n}",
  "docs/notes.md": "Nothing here.\nA price: $9.99 (a.b)\n",
}

describe("literal", () => {
  test("finds every occurrence with its line and column", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, SOURCES)
    const { output, truncated } = await search(ws.root, { query: "alpha" })
    expect(truncated).toBe(false)
    expect(output.matches).toEqual([
      { path: "src/a.ts", line: 1, column: 7, preview: "const alpha = 1" },
      { path: "src/a.ts", line: 3, column: 4, preview: "// alpha and alpha" },
      { path: "src/a.ts", line: 3, column: 14, preview: "// alpha and alpha" },
      { path: "src/b.ts", line: 1, column: 22, preview: "export function beta(alpha: number) {" },
      { path: "src/b.ts", line: 2, column: 10, preview: "  return alpha + 1" },
    ])
    // a.txt, empty.txt, dir/b.txt and the three above.
    expect(output.filesSearched).toBe(6)
    expect(output.filesSkipped).toBe(0)
  })

  test("the case flag widens the search", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, SOURCES)
    const { output } = await search(ws.root, {
      query: "ALPHA",
      caseSensitive: false,
      prefix: "src",
    })
    expect(output.matches.map((m) => `${m.path}:${m.line}:${m.column}`)).toEqual([
      "src/a.ts:1:7",
      "src/a.ts:2:7",
      "src/a.ts:3:4",
      "src/a.ts:3:14",
      "src/b.ts:1:22",
      "src/b.ts:2:10",
    ])
    expect((await search(ws.root, { query: "ALPHA" })).output.matches).toEqual([])
  })

  test("characters that mean something in a regular expression are taken literally", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, SOURCES)
    for (const caseSensitive of [true, false]) {
      const { output } = await search(ws.root, { query: "$9.99 (a.b)", caseSensitive })
      expect(output.matches).toEqual([
        { path: "docs/notes.md", line: 2, column: 10, preview: "A price: $9.99 (a.b)" },
      ])
      expect((await search(ws.root, { query: "a.ts", caseSensitive })).output.matches).toEqual([])
    }
  })

  test("no match is an empty result, not an error", async () => {
    await using ws = await workspace()
    const { output, truncated } = await search(ws.root, { query: "absent" })
    expect(output).toEqual({ matches: [], filesSearched: 3, filesSkipped: 0 })
    expect(truncated).toBe(false)
  })
})

describe("regex", () => {
  test("matches per line, anchors included", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, SOURCES)
    const { output } = await search(ws.root, { query: "^const (\\w+) = \\d$", mode: "regex" })
    expect(output.matches.map((m) => `${m.path}:${m.line}:${m.column}`)).toEqual([
      "src/a.ts:1:1",
      "src/a.ts:2:1",
    ])
    const insensitive = await search(ws.root, {
      query: "ALPHA\\b",
      mode: "regex",
      caseSensitive: false,
      paths: ["src/b.ts"],
    })
    expect(insensitive.output.matches.map((m) => m.column)).toEqual([22, 10])
  })

  test("a pattern that can match nothing reports no empty matches", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, SOURCES)
    const { output } = await search(ws.root, { query: "z*", mode: "regex", paths: ["src/b.ts"] })
    expect(output.matches).toEqual([])
  })

  test("an invalid or over-long pattern is refused without echoing it", async () => {
    await using ws = await workspace()
    const registry = await registryFor(ws.root)
    for (const query of ["(unclosed", "a".repeat(257)]) {
      const failure = await failureOf(
        registry.execute(
          "t",
          computeRequest("code.search", { root: ws.root, query, mode: "regex" }),
          live(),
        ),
      )
      expect(failure.code).toBe("invalid_input")
      expect(failure.message).not.toContain(query)
    }
    // The same length is fine for a literal.
    expect((await search(ws.root, { query: "a".repeat(257) })).output.matches).toEqual([])
  })
})

describe("scope", () => {
  test("paths searches exactly those files, in the order given", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, SOURCES)
    const { output } = await search(ws.root, {
      query: "alpha",
      paths: ["src/b.ts", "missing.ts", "src", "src/a.ts"],
      maxMatchesPerFile: 1,
    })
    expect(output.matches.map((m) => m.path)).toEqual(["src/b.ts", "src/a.ts"])
    expect(output.filesSearched).toBe(2)
    expect(output.filesSkipped).toBe(2)
  })

  test("paths and prefix together are refused", async () => {
    await using ws = await workspace()
    const registry = await registryFor(ws.root)
    const failure = await failureOf(
      registry.execute(
        "t",
        computeRequest("code.search", {
          root: ws.root,
          query: "x",
          paths: ["a.txt"],
          prefix: "dir",
        }),
        live(),
      ),
    )
    expect(failure.code).toBe("invalid_input")
  })

  test("in a git work tree, ignored files are not searched", async () => {
    await using ws = await repository({
      ".gitignore": "build/\n",
      "src/a.ts": "needle\n",
      "build/out.js": "needle\n",
    })
    const { output } = await search(ws.root, { query: "needle" })
    expect(output.matches.map((m) => m.path)).toEqual(["src/a.ts"])
  })

  test("binary and oversized files are skipped and counted", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, {
      "picture.png": "needle",
      "nul.txt": "needle\0needle",
      "big.txt": `needle\n${"x".repeat(1024 * 1024)}`,
      "fits.txt": `needle\n${"x".repeat(1024 * 1024 - 7)}`,
    })
    const { output } = await search(ws.root, { query: "needle" })
    expect(output.matches.map((m) => m.path)).toEqual(["fits.txt"])
    expect(output.filesSkipped).toBe(3)
    expect(output.filesSearched).toBe(4)
  })
})

describe("limits", () => {
  test("maxMatchesPerFile stops one file and moves on, and says so", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, { "one.txt": "x x x x\n", "two.txt": "x\n" })
    const { output, truncated } = await search(ws.root, { query: "x", maxMatchesPerFile: 2 })
    expect(output.matches.map((m) => `${m.path}:${m.column}`)).toEqual([
      "one.txt:1",
      "one.txt:3",
      "two.txt:1",
    ])
    expect(truncated).toBe(true)
    const exact = await search(ws.root, { query: "x", maxMatchesPerFile: 4 })
    expect(exact.output.matches).toHaveLength(5)
    expect(exact.truncated).toBe(false)
  })

  test("maxResults stops the whole search", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, { "one.txt": "x x x x\n", "two.txt": "x\n" })
    const { output, truncated } = await search(
      ws.root,
      { query: "x" },
      { limits: { maxResults: 3 } },
    )
    expect(output.matches).toHaveLength(3)
    expect(truncated).toBe(true)
    const exact = await search(ws.root, { query: "x" }, { limits: { maxResults: 5 } })
    expect(exact.output.matches).toHaveLength(5)
    expect(exact.truncated).toBe(false)
  })

  test("the result stays under maxOutputBytes", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, { "many.txt": `${"needle in a line of some length\n".repeat(400)}` })
    const registry = await registryFor(ws.root)
    const result = await registry.execute(
      "t",
      computeRequest(
        "code.search",
        { root: ws.root, query: "needle", maxMatchesPerFile: 1000 },
        { limits: { maxOutputBytes: 4096 } },
      ),
      live(),
    )
    expect(result.truncated).toBe(true)
    expect(Buffer.byteLength(JSON.stringify(result.output))).toBeLessThanOrEqual(4096)
    expect((result.output as unknown as Found).matches.length).toBeGreaterThan(10)
  })

  test("a preview is at most 200 characters and still shows the match", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, {
      "long.txt": `${"a".repeat(150)}needle${"b".repeat(500)}NEEDLE${"c".repeat(300)}\n`,
    })
    const { output } = await search(ws.root, { query: "needle", caseSensitive: false })
    expect(output.matches.map((m) => m.column)).toEqual([151, 657])
    for (const match of output.matches) {
      expect(match.preview).toHaveLength(200)
      expect(match.preview.toLowerCase()).toContain("needle")
    }
  })
})
