import { describe, expect, test } from "bun:test"
import {
  EdgeInput,
  escapeLike,
  FileInput,
  MAX_BATCH_FILES,
  MAX_BATCH_UNCHANGED,
  MAX_EDGES_PER_FILE,
  MAX_SYMBOLS_PER_FILE,
  NewRepository,
  SnapshotBatch,
  StartSnapshot,
  SymbolInput,
} from "../src/repository/domain.ts"

const HASH = "ab".repeat(32)
const symbol = {
  name: "run",
  kind: "function",
  exported: true,
  startLine: 1,
  endLine: 2,
}
const file = {
  path: "src/a.ts",
  hash: HASH,
  bytes: 10,
  language: "typescript",
}
const ok = (schema: { safeParse(v: unknown): { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success

describe("repository index contract", () => {
  test("escapeLike makes LIKE wildcards and the escape character literal", () => {
    expect(escapeLike("plain")).toBe("plain")
    expect(escapeLike("100%_done\\")).toBe("100\\%\\_done\\\\")
  })

  test("a repository name is a short lower-case slug", () => {
    expect(ok(NewRepository, { name: "bunnyts" })).toBe(true)
    for (const name of ["", "Upper", "a b", "-lead", "a".repeat(64), "a/b"]) {
      expect(ok(NewRepository, { name })).toBe(false)
    }
    expect(ok(NewRepository, { name: "ok", extra: 1 })).toBe(false)
  })

  test("a snapshot's commit is hex and its branch is one printable line", () => {
    expect(ok(StartSnapshot, {})).toBe(true)
    expect(ok(StartSnapshot, { commit: "493eb82", branch: "feat/index" })).toBe(true)
    expect(ok(StartSnapshot, { commit: "not-hex" })).toBe(false)
    expect(ok(StartSnapshot, { commit: "abc" })).toBe(false)
    expect(ok(StartSnapshot, { branch: "a\nb" })).toBe(false)
    expect(ok(StartSnapshot, { branch: "b".repeat(201) })).toBe(false)
  })

  test("a symbol has a bounded name, a known kind, ordered lines and a hex signature hash", () => {
    expect(ok(SymbolInput, symbol)).toBe(true)
    expect(ok(SymbolInput, { ...symbol, signatureHash: HASH })).toBe(true)
    expect(ok(SymbolInput, { ...symbol, name: "n".repeat(201) })).toBe(false)
    expect(ok(SymbolInput, { ...symbol, name: "" })).toBe(false)
    expect(ok(SymbolInput, { ...symbol, name: "a\u0000b" })).toBe(false)
    expect(ok(SymbolInput, { ...symbol, kind: "macro" })).toBe(false)
    expect(ok(SymbolInput, { ...symbol, startLine: 0 })).toBe(false)
    expect(ok(SymbolInput, { ...symbol, startLine: 5, endLine: 4 })).toBe(false)
    expect(ok(SymbolInput, { ...symbol, signatureHash: "ABC" })).toBe(false)
    expect(ok(SymbolInput, { ...symbol, body: "function run() {}" })).toBe(false)
  })

  test("an edge has a bounded specifier, a known kind and a relative target", () => {
    expect(ok(EdgeInput, { specifier: "zod", kind: "import" })).toBe(true)
    expect(ok(EdgeInput, { specifier: "./b.ts", kind: "type", toPath: "src/b.ts" })).toBe(true)
    expect(ok(EdgeInput, { specifier: "s".repeat(501), kind: "import" })).toBe(false)
    expect(ok(EdgeInput, { specifier: "./b.ts", kind: "require" })).toBe(false)
    for (const toPath of ["../b.ts", "/etc/passwd", "src\\b.ts", "C:/b.ts", "a//b", ""]) {
      expect(ok(EdgeInput, { specifier: "./b.ts", kind: "import", toPath })).toBe(false)
    }
  })

  test("a file has a relative path, a sha-256, a size and bounded lists", () => {
    expect(ok(FileInput, file)).toBe(true)
    for (const path of ["../a.ts", "/a.ts", "a\\b.ts", "./a.ts", "p".repeat(1025)]) {
      expect(ok(FileInput, { ...file, path })).toBe(false)
    }
    expect(ok(FileInput, { ...file, hash: "abc" })).toBe(false)
    expect(ok(FileInput, { ...file, bytes: -1 })).toBe(false)
    expect(ok(FileInput, { ...file, language: "Type Script" })).toBe(false)
    expect(ok(FileInput, { ...file, content: "export const a = 1" })).toBe(false)
    const symbols = (n: number) => Array.from({ length: n }, () => symbol)
    const edges = (n: number) =>
      Array.from({ length: n }, () => ({ specifier: "zod", kind: "import" }))
    expect(ok(FileInput, { ...file, symbols: symbols(MAX_SYMBOLS_PER_FILE) })).toBe(true)
    expect(ok(FileInput, { ...file, symbols: symbols(MAX_SYMBOLS_PER_FILE + 1) })).toBe(false)
    expect(ok(FileInput, { ...file, edges: edges(MAX_EDGES_PER_FILE) })).toBe(true)
    expect(ok(FileInput, { ...file, edges: edges(MAX_EDGES_PER_FILE + 1) })).toBe(false)
  })

  test("a batch is bounded and names each file once", () => {
    const files = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ ...file, path: `f${i}.ts` }))
    const paths = (n: number) => Array.from({ length: n }, (_, i) => `u${i}.ts`)
    expect(ok(SnapshotBatch, {})).toBe(true)
    expect(ok(SnapshotBatch, { files: files(MAX_BATCH_FILES) })).toBe(true)
    expect(ok(SnapshotBatch, { files: files(MAX_BATCH_FILES + 1) })).toBe(false)
    expect(ok(SnapshotBatch, { unchanged: paths(MAX_BATCH_UNCHANGED) })).toBe(true)
    expect(ok(SnapshotBatch, { unchanged: paths(MAX_BATCH_UNCHANGED + 1) })).toBe(false)
    expect(ok(SnapshotBatch, { unchanged: ["../x"] })).toBe(false)
    expect(ok(SnapshotBatch, { files: [file, file] })).toBe(false)
  })
})
