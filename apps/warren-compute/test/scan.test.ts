/** `filesystem.scan` on the TypeScript backend: git and walked listings, paging, filters. */
import { describe, expect, test } from "bun:test"
import { rm } from "node:fs/promises"
import { join } from "node:path"
import { TypeScriptBackend } from "../src/typescript/backend.ts"
import {
  commitAll,
  computeRequest,
  failureOf,
  live,
  registryFor,
  repository,
  run,
  workspace,
  writeFiles,
} from "./helpers.ts"

interface Scanned {
  source: string
  files: { path: string; bytes: number; binary: boolean }[]
  nextCursor?: string
}

const scan = async (
  root: string,
  input: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): Promise<{ output: Scanned; truncated: boolean }> => {
  const result = await run(root, "filesystem.scan", input, extra)
  return { output: result.output as unknown as Scanned, truncated: result.truncated }
}

const TREE = {
  ".gitignore": "ignored/\n*.log\n",
  "README.md": "# readme\n",
  "src/a.ts": "export const a = 1\n",
  "src/b.ts": "export const b = 2\n",
  "src/deep/c.ts": "export const c = 3\n",
  "image.png": "not really a picture",
  "data.blob": new Uint8Array([1, 2, 0, 3]),
}

describe("in a git work tree", () => {
  test("lists tracked and untracked files, and nothing .gitignore hides", async () => {
    await using ws = await repository(TREE)
    commitAll(ws.root, "first")
    await writeFiles(ws.root, {
      "untracked.txt": "new",
      "ignored/x.txt": "hidden",
      "debug.log": "hidden",
      "src/trace.log": "hidden",
    })
    const { output, truncated } = await scan(ws.root)
    expect(truncated).toBe(false)
    expect(output.nextCursor).toBeUndefined()
    expect(output.source).toBe("git")
    expect(output.files).toEqual([
      { path: ".gitignore", bytes: 15, binary: false },
      { path: "README.md", bytes: 9, binary: false },
      { path: "data.blob", bytes: 4, binary: true },
      { path: "image.png", bytes: 20, binary: true },
      { path: "src/a.ts", bytes: 19, binary: false },
      { path: "src/b.ts", bytes: 19, binary: false },
      { path: "src/deep/c.ts", bytes: 19, binary: false },
      { path: "untracked.txt", bytes: 3, binary: false },
    ])
  })

  test("a tracked file deleted from the work tree is not listed", async () => {
    await using ws = await repository(TREE)
    commitAll(ws.root, "first")
    await rm(join(ws.root, "src", "a.ts"))
    const { output } = await scan(ws.root)
    expect(output.files.map((f) => f.path)).not.toContain("src/a.ts")
    expect(output.files).toHaveLength(6)
  })

  test("prefix limits the listing to one directory", async () => {
    await using ws = await repository(TREE)
    const { output } = await scan(ws.root, { prefix: "src" })
    expect(output.files.map((f) => f.path)).toEqual(["src/a.ts", "src/b.ts", "src/deep/c.ts"])
    expect((await scan(ws.root, { prefix: "src/deep" })).output.files).toHaveLength(1)
  })

  test("a prefix that starts like pathspec magic is taken as a plain directory", async () => {
    await using ws = await repository(TREE)
    expect((await scan(ws.root, { prefix: ":(glob)**" })).output.files).toEqual([])
  })

  test("exclude removes matching files and whole directories", async () => {
    await using ws = await repository(TREE)
    const paths = async (exclude: string[]): Promise<string[]> =>
      (await scan(ws.root, { exclude })).output.files.map((f) => f.path)
    expect(await paths(["src"])).toEqual([".gitignore", "README.md", "data.blob", "image.png"])
    expect(await paths(["**/deep", "*.md", "**/*.png"])).toEqual([
      ".gitignore",
      "data.blob",
      "src/a.ts",
      "src/b.ts",
    ])
    expect(await paths(["**/*.ts"])).toEqual([".gitignore", "README.md", "data.blob", "image.png"])
  })

  test("without git the same tree is walked instead", async () => {
    await using ws = await repository(TREE)
    await writeFiles(ws.root, { "debug.log": "now visible" })
    const registry = await registryFor(ws.root, [
      new TypeScriptBackend({ git: join(ws.root, "no-such-git") }),
    ])
    const result = await registry.execute(
      "t",
      computeRequest("filesystem.scan", { root: ws.root }),
      live(),
    )
    const output = result.output as unknown as Scanned
    expect(output.source).toBe("walk")
    const paths = output.files.map((f) => f.path)
    expect(paths).toContain("debug.log")
    expect(paths.some((p) => p.startsWith(".git/"))).toBe(false)
  })
})

describe("outside a git work tree", () => {
  test("walks the directories, skipping .git and node_modules", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, {
      "node_modules/pkg/index.js": "x",
      "dir/node_modules/pkg/index.js": "x",
      ".git/config": "x",
      "dir/zero.bin": "text, but the extension says otherwise",
      "nul.txt": "a\0b",
    })
    const { output, truncated } = await scan(ws.root)
    expect(truncated).toBe(false)
    expect(output).toEqual({
      source: "walk",
      files: [
        { path: "a.txt", bytes: 5, binary: false },
        { path: "dir/b.txt", bytes: 1, binary: false },
        { path: "dir/zero.bin", bytes: 38, binary: true },
        { path: "empty.txt", bytes: 0, binary: false },
        { path: "nul.txt", bytes: 3, binary: true },
      ],
    })
  })

  test("the inside of .git is walked: git cannot list it, and that failure is not the answer", async () => {
    await using ws = await repository({ "a.txt": "a" })
    await writeFiles(ws.root, { ".git/info/note.txt": "kept by hand" })
    const { output } = await scan(join(ws.root, ".git"), { prefix: "info" })
    expect(output.source).toBe("walk")
    expect(output.files.map((f) => f.path)).toContain("info/note.txt")
  })

  test("exclude and prefix apply to a walk", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, { "dist/out.js": "x", "dir/dist/out.js": "x", "dir/keep.log": "x" })
    const paths = async (input: Record<string, unknown>): Promise<string[]> =>
      (await scan(ws.root, input)).output.files.map((f) => f.path)
    expect(await paths({ exclude: ["**/dist", "**/*.log"] })).toEqual([
      "a.txt",
      "dir/b.txt",
      "empty.txt",
    ])
    expect(await paths({ prefix: "dir", exclude: ["dir/dist"] })).toEqual([
      "dir/b.txt",
      "dir/keep.log",
    ])
  })

  test("a prefix that is missing lists nothing; one that is a file is refused", async () => {
    await using ws = await workspace()
    expect((await scan(ws.root, { prefix: "absent" })).output.files).toEqual([])
    const registry = await registryFor(ws.root)
    const failure = await failureOf(
      registry.execute(
        "t",
        computeRequest("filesystem.scan", { root: ws.root, prefix: "a.txt" }),
        live(),
      ),
    )
    expect(failure.code).toBe("invalid_input")
  })
})

describe("paging", () => {
  const many = Object.fromEntries(
    Array.from({ length: 23 }, (_, i) => [`f/${String(i).padStart(2, "0")}-é.txt`, `${i}`]),
  )

  for (const [name, make] of Object.entries({ git: repository, walk: workspace })) {
    test(`pages join into the full listing, in order, without repeats (${name})`, async () => {
      await using ws = await make()
      await writeFiles(ws.root, many)
      const all = (await scan(ws.root)).output.files
      const paged: Scanned["files"] = []
      let cursor: string | undefined
      let pages = 0
      do {
        const { output, truncated } = await scan(ws.root, cursor === undefined ? {} : { cursor }, {
          limits: { maxResults: 5 },
        })
        expect(output.files.length).toBeLessThanOrEqual(5)
        expect(truncated).toBe(output.nextCursor !== undefined)
        paged.push(...output.files)
        cursor = output.nextCursor
        pages++
      } while (cursor !== undefined)
      expect(paged).toEqual(all)
      expect(pages).toBe(Math.ceil(all.length / 5))
    })
  }

  test("a page stays under maxOutputBytes and the next one carries on", async () => {
    await using ws = await workspace()
    await writeFiles(ws.root, many)
    const registry = await registryFor(ws.root)
    const all = (await scan(ws.root)).output.files
    const paged: Scanned["files"] = []
    let cursor: string | undefined
    do {
      const result = await registry.execute(
        "t",
        computeRequest(
          "filesystem.scan",
          { root: ws.root, ...(cursor === undefined ? {} : { cursor }) },
          { limits: { maxOutputBytes: 1200 } },
        ),
        live(),
      )
      expect(Buffer.byteLength(JSON.stringify(result.output))).toBeLessThanOrEqual(1200)
      const output = result.output as unknown as Scanned
      paged.push(...output.files)
      cursor = output.nextCursor
    } while (cursor !== undefined)
    expect(paged).toEqual(all)
  })

  test("a limit too small for one file is an error, not an empty page", async () => {
    await using ws = await workspace()
    const registry = await registryFor(ws.root)
    const failure = await failureOf(
      registry.execute(
        "t",
        computeRequest("filesystem.scan", { root: ws.root }, { limits: { maxOutputBytes: 100 } }),
        live(),
      ),
    )
    expect(failure.code).toBe("resource_exhausted")
  })

  test("a cursor past the last file gives an empty last page", async () => {
    await using ws = await workspace()
    const { output, truncated } = await scan(ws.root, { cursor: "zzz" })
    expect(output.files).toEqual([])
    expect(truncated).toBe(false)
  })
})
