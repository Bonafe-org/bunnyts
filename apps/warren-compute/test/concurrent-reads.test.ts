/**
 * `content.hash` and `code.search` read several files at once. What they answer must be
 * what reading one file at a time answers: same order, same counts, same stopping point,
 * same refusal.
 */
import { describe, expect, test } from "bun:test"
import { FILES_AT_ONCE } from "../src/typescript/ahead.ts"
import { WHOLE_FILE_BYTES } from "../src/typescript/content-hash.ts"
import {
  HELLO_SHA256,
  computeRequest,
  failureOf,
  hashRequest,
  linkOutside,
  live,
  registryFor,
  run,
  workspace,
  writeFiles,
} from "./helpers.ts"

/** Many more files than are open at once, of sizes that finish in a different order. */
const MANY = FILES_AT_ONCE * 6 + 5

function fileSet(): { files: Record<string, string>; paths: string[] } {
  const files: Record<string, string> = {}
  for (let i = 0; i < MANY; i++) {
    // Earlier files are larger, so later ones tend to be read first.
    const filler = "x".repeat((MANY - i) * 200)
    files[`many/f${String(i).padStart(3, "0")}.txt`] = `file ${i}\nneedle ${i}\n${filler}\n`
  }
  return { files, paths: Object.keys(files) }
}

const sha256 = (text: string): string => new Bun.CryptoHasher("sha256").update(text).digest("hex")

describe("content.hash over many files", () => {
  test("answers in the order of the request, each file with its own hash", async () => {
    await using ws = await workspace()
    const { files, paths } = fileSet()
    await writeFiles(ws.root, files)
    // Not sorted, and with paths that are not files in between.
    const asked = [...paths.slice(40), "missing.txt", ...paths.slice(0, 40), "dir"]
    const registry = await registryFor(ws.root)
    const result = await registry.execute("t", hashRequest(ws.root, asked), live())
    const expected = asked.map((path) => {
      if (path === "missing.txt") return { path, error: "not_found" }
      if (path === "dir") return { path, error: "not_a_file" }
      return { path, sha256: sha256(files[path]!), bytes: files[path]!.length }
    })
    expect(result.output).toEqual({ algorithm: "sha256", files: expected })
    expect(result.truncated).toBe(false)
  })

  test("a file too large to read in one piece is streamed to the same hash", async () => {
    await using ws = await workspace()
    const large = "0123456789abcdef".repeat((WHOLE_FILE_BYTES / 16) * 3 + 1)
    const edge = "e".repeat(WHOLE_FILE_BYTES)
    await writeFiles(ws.root, { "large.txt": large, "edge.txt": edge, "over.txt": `${edge}!` })
    const registry = await registryFor(ws.root)
    const asked = ["large.txt", "a.txt", "edge.txt", "over.txt"]
    const result = await registry.execute("t", hashRequest(ws.root, asked), live())
    expect((result.output as { files: unknown[] }).files).toEqual([
      { path: "large.txt", sha256: sha256(large), bytes: large.length },
      { path: "a.txt", sha256: HELLO_SHA256, bytes: 5 },
      { path: "edge.txt", sha256: sha256(edge), bytes: edge.length },
      { path: "over.txt", sha256: sha256(`${edge}!`), bytes: edge.length + 1 },
    ])
  })

  test("maxResults cuts the request, not the middle of it", async () => {
    await using ws = await workspace()
    const { files, paths } = fileSet()
    await writeFiles(ws.root, files)
    const registry = await registryFor(ws.root)
    const result = await registry.execute(
      "t",
      hashRequest(ws.root, paths, { limits: { maxResults: 20 } }),
      live(),
    )
    const listed = (result.output as { files: { path: string }[] }).files.map((f) => f.path)
    expect(listed).toEqual(paths.slice(0, 20))
    expect(result.truncated).toBe(true)
  })

  test("a link that leaves the root fails the request, wherever it is in the list", async () => {
    await using ws = await workspace()
    const links = await linkOutside(ws)
    if (!links.file) return // The platform refused to make the link.
    const { files, paths } = fileSet()
    await writeFiles(ws.root, files)
    const registry = await registryFor(ws.root)
    for (const at of [0, 50, paths.length]) {
      const asked = [...paths.slice(0, at), "link.txt", ...paths.slice(at)]
      const failure = await failureOf(registry.execute("t", hashRequest(ws.root, asked), live()))
      expect(failure.code).toBe("invalid_input")
    }
  })

  test("a request abandoned before it starts hashes nothing", async () => {
    await using ws = await workspace()
    const { files, paths } = fileSet()
    await writeFiles(ws.root, files)
    const registry = await registryFor(ws.root)
    const abandoned = AbortSignal.abort()
    const failure = await failureOf(registry.execute("t", hashRequest(ws.root, paths), abandoned))
    expect(failure.code).toBe("cancelled")
  })
})

interface Found {
  matches: { path: string; line: number; column: number; preview: string }[]
  filesSearched: number
  filesSkipped: number
}

describe("code.search over many files", () => {
  test("matches come in path order, one per file, with the counts of a full pass", async () => {
    await using ws = await workspace()
    const { files, paths } = fileSet()
    await writeFiles(ws.root, { ...files, "many/blob.bin": "needle in a binary name" })
    const result = await run(ws.root, "code.search", { query: "needle", prefix: "many" })
    const output = result.output as unknown as Found
    expect(output.matches).toEqual(
      paths.map((path, i) => ({ path, line: 2, column: 1, preview: `needle ${i}` })),
    )
    expect(output.filesSearched).toBe(MANY)
    expect(output.filesSkipped).toBe(1)
    expect(result.truncated).toBe(false)
  })

  test("stopping at maxResults counts only the files searched up to there", async () => {
    await using ws = await workspace()
    const { files, paths } = fileSet()
    await writeFiles(ws.root, files)
    const result = await run(
      ws.root,
      "code.search",
      { query: "needle", prefix: "many" },
      { limits: { maxResults: 10 } },
    )
    const output = result.output as unknown as Found
    expect(output.matches.map((m) => m.path)).toEqual(paths.slice(0, 10))
    // The eleventh file is the one whose match did not fit; files read ahead of it are
    // not counted, because they were not searched.
    expect(output.filesSearched).toBe(11)
    expect(output.filesSkipped).toBe(0)
    expect(result.truncated).toBe(true)
  })

  test("named paths are searched in the order named, and a refused one fails at its turn", async () => {
    await using ws = await workspace()
    const { files, paths } = fileSet()
    await writeFiles(ws.root, files)
    const named = [...paths].reverse()
    const result = await run(ws.root, "code.search", { query: "needle", paths: named })
    const output = result.output as unknown as Found
    expect(output.matches.map((m) => m.path)).toEqual(named)

    const links = await linkOutside(ws)
    if (!links.file) return // The platform refused to make the link.
    const registry = await registryFor(ws.root)
    const withLink = [...paths.slice(0, 30), "link.txt", ...paths.slice(30)]
    const failure = await failureOf(
      registry.execute(
        "t",
        computeRequest("code.search", { root: ws.root, query: "needle", paths: withLink }),
        live(),
      ),
    )
    expect(failure.code).toBe("invalid_input")

    // Stopped by maxResults before the link's turn: the link is never reached.
    const stopped = await registry.execute(
      "t",
      computeRequest(
        "code.search",
        { root: ws.root, query: "needle", paths: withLink },
        { limits: { maxResults: 5 } },
      ),
      live(),
    )
    expect((stopped.output as unknown as Found).matches).toHaveLength(5)
    expect(stopped.truncated).toBe(true)
  })
})
