/** Context selection over an index held in memory: ranking, reasons and the budget. */
import { describe, expect, test } from "bun:test"
import { estimateTokens, pathWords, queryTerms, selectContext } from "../src/context.ts"
import {
  type IndexedEdge,
  type IndexedSymbol,
  type IndexReader,
  NotAnswered,
} from "../src/index-reader.ts"

interface File {
  bytes?: number
  symbols?: [name: string, exported?: boolean][]
  imports?: string[]
}

/** An index of `files`, answering the way Warren's routes do. */
function index(files: Record<string, File>, calls: string[] = []): IndexReader {
  const symbols: IndexedSymbol[] = Object.entries(files).flatMap(([path, file]) =>
    (file.symbols ?? []).map(([name, exported = true], i) => ({
      path,
      name,
      kind: "function",
      exported,
      startLine: i * 10 + 1,
      endLine: i * 10 + 9,
    })),
  )
  const edges: IndexedEdge[] = Object.entries(files).flatMap(([path, file]) =>
    (file.imports ?? []).map((toPath) => ({ path, specifier: toPath, kind: "import", toPath })),
  )
  return {
    symbols: async (query, filter) => {
      calls.push(`symbols ${query}`)
      return symbols
        .filter((s) => s.name.toLowerCase().includes(query.toLowerCase()))
        .slice(0, filter?.limit ?? 100)
    },
    outline: async (path) => {
      calls.push(`outline ${path}`)
      const file = files[path]
      if (file === undefined) throw new NotAnswered("not_found", "not in the index")
      return {
        file: { path, bytes: file.bytes ?? 4000, language: "typescript" },
        symbols: symbols.filter((s) => s.path === path),
      }
    },
    dependencies: async (path) => edges.filter((e) => e.path === path),
    dependents: async (path) => ({
      edges: edges.filter((e) => e.toPath === path),
      truncated: false,
    }),
    impact: async () => ({ files: [], truncated: false }),
    files: async (_prefix, limit = 100, contains = "") => {
      calls.push(`files ${contains}`)
      const found = Object.keys(files)
        .filter((path) => path.toLowerCase().includes(contains.toLowerCase()))
        .sort()
      return {
        files: found.slice(0, limit).map((path) => ({ path })),
        next: found.length > limit ? found[limit - 1]! : null,
      }
    },
  }
}

const REPO: Record<string, File> = {
  "src/leases.ts": { bytes: 8000, symbols: [["renewLease"], ["expireLeases"], ["fence", false]] },
  "src/hub.ts": {
    bytes: 12_000,
    symbols: [["WorkerHub"], ["dispatch"]],
    imports: ["src/leases.ts"],
  },
  "src/budget.ts": { symbols: [["reserveBudget"], ["settle"]] },
  "src/http.ts": { symbols: [["createApp"]], imports: ["src/hub.ts", "src/budget.ts"] },
  "src/unrelated.ts": { symbols: [["formatDate"]] },
}
const roomy = { maxInputTokens: 10_000 }

describe("queryTerms", () => {
  test("keeps words worth searching: names first, then longer words", () => {
    expect(
      queryTerms("How does renewLease work when the lease expires?").map((t) => t.text),
    ).toEqual(["renewLease", "expires", "lease"])
  })

  test("drops short and common words, and repeats", () => {
    expect(queryTerms("what is the file that does this and the Lease lease")).toEqual([
      { text: "Lease", identifier: false },
    ])
  })

  test("never searches for more than ten words", () => {
    const many = Array.from({ length: 30 }, (_, i) => `word${"x".repeat(i + 1)}`).join(" ")
    expect(queryTerms(many)).toHaveLength(10)
  })
})

describe("selectContext", () => {
  test("ranks the file that declares the name asked about first, with its neighbours", async () => {
    const selection = await selectContext(index(REPO), {
      query: "How does renewLease decide a lease is still held?",
      budget: roomy,
    })
    expect(selection.files.map((f) => f.path)).toEqual(["src/leases.ts", "src/hub.ts"])
    expect(selection.files[0]!.reasons[0]).toBe("declares renewLease")
    expect(selection.files[1]!.reasons).toContain("imports src/leases.ts")
    expect(selection.text).toContain("## src/leases.ts (8000 bytes): declares renewLease")
    expect(selection.text).toContain("1-9 export function renewLease")
    expect(selection.text).not.toContain("formatDate")
  })

  test("reports estimated tokens against reading the chosen files whole", async () => {
    const selection = await selectContext(index(REPO), { query: "renewLease", budget: roomy })
    expect(selection.tokensSelected).toBe(
      selection.files.reduce((sum, file) => sum + file.tokens, 0),
    )
    expect(selection.tokensSelected).toBeGreaterThanOrEqual(estimateTokens(selection.text))
    // 8000 and 12000 bytes are about 5000 tokens when read whole.
    expect(selection.tokensAvoided).toBe(5000 - selection.tokensSelected)
  })

  test("never exceeds the budget, and says what it left out", async () => {
    const full = await selectContext(index(REPO), { query: "renewLease", budget: roomy })
    const budget = full.files[0]!.tokens + 5
    const tight = await selectContext(index(REPO), {
      query: "renewLease",
      budget: { maxInputTokens: budget + 300, reservedTokens: 300 },
    })
    expect(tight.tokensSelected).toBeLessThanOrEqual(budget)
    expect(tight.files.map((f) => f.path)).toEqual(["src/leases.ts"])
    expect(tight.overBudget).toBe(1)

    const none = await selectContext(index(REPO), {
      query: "renewLease",
      budget: { maxInputTokens: 3 },
    })
    expect(none).toMatchObject({ text: "", files: [], tokensSelected: 0, overBudget: 2 })
  })

  test("lists exported declarations only when the whole outline does not fit", async () => {
    const full = await selectContext(index(REPO), {
      query: "renewLease",
      budget: roomy,
      maxFiles: 1,
    })
    const tight = await selectContext(index(REPO), {
      query: "renewLease",
      budget: { maxInputTokens: full.tokensSelected - 2 },
      maxFiles: 1,
    })
    expect(full.text).toContain("function fence")
    expect(tight.files[0]!.reduced).toBe(true)
    expect(tight.text).not.toContain("function fence")
    expect(tight.text).toContain("export function renewLease")
  })

  test("files named in the request or given as seeds come first", async () => {
    const named = await selectContext(index(REPO), {
      query: "why does src/budget.ts call renewLease?",
      budget: roomy,
    })
    expect(named.files[0]!.path).toBe("src/budget.ts")
    expect(named.files[0]!.reasons[0]).toBe("named in the request")

    const seeded = await selectContext(index(REPO), {
      query: "anything",
      seeds: ["src/unrelated.ts", "src/missing.ts"],
      budget: roomy,
    })
    expect(seeded.files.map((f) => f.path)).toEqual(["src/unrelated.ts"])
  })

  test("a recent change lifts a file that already matched, and adds none by itself", async () => {
    const repo: Record<string, File> = {
      "a/settle.ts": { symbols: [["settleOrder"]] },
      "b/settle.ts": { symbols: [["settleInvoice"]] },
      "c/other.ts": { symbols: [["other"]] },
    }
    const plain = await selectContext(index(repo), { query: "settle", budget: roomy })
    expect(plain.files.map((f) => f.path)).toEqual(["a/settle.ts", "b/settle.ts"])
    const recent = await selectContext(index(repo), {
      query: "settle",
      changed: ["b/settle.ts", "c/other.ts"],
      budget: roomy,
    })
    expect(recent.files.map((f) => f.path)).toEqual(["b/settle.ts", "a/settle.ts"])
    expect(recent.files[0]!.reasons).toContain("changed recently")
  })

  test("a word that matches many names counts for less than one that matches few", async () => {
    const repo: Record<string, File> = { "rare.ts": { symbols: [["quorum"]] } }
    for (let i = 0; i < 20; i++) repo[`common${i}.ts`] = { symbols: [[`store${i}`]] }
    const selection = await selectContext(index(repo), { query: "store quorum", budget: roomy })
    expect(selection.files[0]!.path).toBe("rare.ts")
  })

  test("a word of the question in a file's path finds the file", async () => {
    // Nothing these files declare is in the question; only their paths are.
    const repo: Record<string, File> = {
      "src/runtime/sub-app.ts": { symbols: [["mount"]] },
      "src/db/migrate.ts": { symbols: [["apply"]] },
      "src/other.ts": { symbols: [["helper"]] },
    }
    const mounting = await selectContext(index(repo), {
      query: "How does a sub-app keep its guards?",
      budget: roomy,
    })
    expect(mounting.files.map((f) => f.path)).toEqual(["src/runtime/sub-app.ts"])
    expect(mounting.files[0]!.reasons).toEqual(["path contains sub-app"])
    // Each word, and the word without a plural or verb ending.
    expect(pathWords("applying database migrations")).toEqual([
      "migrations",
      "migration",
      "applying",
      "database",
      "apply",
    ])
  })

  test("a file's own name counts for more than a directory or a part of a name", async () => {
    const repo: Record<string, File> = {
      "src/relay.ts": {},
      "src/relay/helpers.ts": {},
      "src/relaying-notes.ts": {},
    }
    const selection = await selectContext(index(repo), { query: "the relay", budget: roomy })
    expect(selection.files.map((f) => f.path)).toEqual([
      "src/relay.ts",
      "src/relay/helpers.ts",
      "src/relaying-notes.ts",
    ])
  })

  test("a word in more paths than one page holds is not used", async () => {
    const repo: Record<string, File> = { "src/quorum.ts": {} }
    for (let i = 0; i < 60; i++) repo[`src/index/part${i}.ts`] = {}
    const selection = await selectContext(index(repo), {
      query: "index quorum",
      budget: roomy,
      maxFiles: 50,
    })
    expect(selection.files.map((f) => f.path)).toEqual(["src/quorum.ts"])
  })

  test("two forms of one word count once for a file", async () => {
    const repo: Record<string, File> = { "src/leases.ts": {}, "src/budget.ts": {} }
    const selection = await selectContext(index(repo), { query: "leases budget", budget: roomy })
    // `leases` and `lease` both match src/leases.ts; it must not outrank on that alone.
    expect(selection.files.map((f) => f.score)).toEqual([
      selection.files[0]!.score,
      selection.files[0]!.score,
    ])
  })

  describe("with a search of contents", () => {
    const repo: Record<string, File> = {
      "src/scheduler.ts": { symbols: [["admit"]] },
      "src/budget.ts": { symbols: [["reserveBudget"]] },
      "src/notes.ts": { symbols: [["helper"]] },
    }
    /** Contents by word, and a record of what was asked. */
    const contents = (asked: string[], answers: Record<string, string[] | "many">) => {
      return async (word: string) => {
        asked.push(word)
        const answer = answers[word] ?? []
        return answer === "many"
          ? // A searcher may list what it saw before giving up; none of it counts.
            { files: [{ path: "src/budget.ts", lines: 3 }], tooMany: true }
          : { files: answer.map((path) => ({ path, lines: 2 })), tooMany: false }
      }
    }

    test("a word in no name and no path finds the file that mentions it", async () => {
      const asked: string[] = []
      const selection = await selectContext(index(repo), {
        query: "How are calls paced?",
        budget: roomy,
        content: contents(asked, { paced: ["src/scheduler.ts"] }),
      })
      // `calls` is searched in its shortest form; `paced` has none of four letters.
      expect(asked.sort()).toEqual(["call", "paced"])
      expect(selection.files.map((f) => f.path)).toEqual(["src/scheduler.ts"])
      expect(selection.files[0]!.reasons).toEqual(["mentions paced"])
    })

    test("a word that already found a name or a path is not searched for", async () => {
      const asked: string[] = []
      await selectContext(index(repo), {
        query: "the budget of the scheduler is paced",
        budget: roomy,
        content: contents(asked, {}),
      })
      // `budget` is in a name and a path, `scheduler` in a path.
      expect(asked).toEqual(["paced"])
    })

    test("a word in too many files adds nothing, and at most five words are searched", async () => {
      const asked: string[] = []
      const selection = await selectContext(index(repo), {
        query: "alpha bravo charlie delta foxtrot golf hotel",
        budget: roomy,
        content: contents(asked, { alpha: "many", bravo: ["src/notes.ts"] }),
      })
      expect(asked).toHaveLength(5)
      expect(selection.files.map((f) => f.path)).toEqual(["src/notes.ts"])
    })

    test("a file the index does not have is left out", async () => {
      const selection = await selectContext(index(repo), {
        query: "paced",
        budget: roomy,
        content: contents([], { paced: [".env", "src/scheduler.ts"] }),
      })
      expect(selection.files.map((f) => f.path)).toEqual(["src/scheduler.ts"])
    })

    test("a failing search ends the selection", async () => {
      const failing = selectContext(index(repo), {
        query: "paced",
        budget: roomy,
        content: async () => {
          throw new Error("no files here")
        },
      })
      await expect(failing).rejects.toThrow("no files here")
    })

    test("without a search, such a word finds nothing", async () => {
      const selection = await selectContext(index(repo), { query: "paced", budget: roomy })
      expect(selection.files).toEqual([])
    })
  })

  test("nothing matching gives an empty selection", async () => {
    const selection = await selectContext(index(REPO), { query: "zzzz qqqq", budget: roomy })
    expect(selection).toMatchObject({ text: "", files: [], candidates: 0, tokensAvoided: 0 })
  })

  test("asks the index a bounded number of questions", async () => {
    const calls: string[] = []
    const big: Record<string, File> = {}
    for (let i = 0; i < 300; i++)
      big[`f${i}.ts`] = { symbols: [[`handler${i}`]], imports: [`f${(i + 1) % 300}.ts`] }
    await selectContext(index(big, calls), { query: "handler ".repeat(40), budget: roomy })
    expect(calls.filter((c) => c.startsWith("symbols")).length).toBeLessThanOrEqual(10)
    expect(calls.filter((c) => c.startsWith("files")).length).toBeLessThanOrEqual(20)
    expect(calls.filter((c) => c.startsWith("outline")).length).toBeLessThanOrEqual(12)
  })

  test("an index that is closed to the caller is an error, not an empty answer", async () => {
    const closed: IndexReader = {
      ...index(REPO),
      symbols: async () => {
        throw new NotAnswered("closed", "the repository index is not open to this task")
      },
    }
    await expect(selectContext(closed, { query: "renewLease", budget: roomy })).rejects.toThrow(
      "not open",
    )
  })
})
