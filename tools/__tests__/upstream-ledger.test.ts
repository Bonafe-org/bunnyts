import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import {
  commitState,
  isOverdue,
  parseLedger,
  rowsFor,
  workOn,
} from "../../.agents/skills/bunny-upstream-triage/scripts/ledger.ts"
import {
  git,
  mainCheckout,
  pathsAtRef,
  readAtRef,
} from "../../.agents/skills/bunny-upstream-triage/scripts/repository.ts"

const LEDGER = `
| Upstream commit | Summary | Class | BunnyTS commit | Notes |
| --------------- | ------- | ----- | -------------- | ----- |
| \`aaaaaaa\` (a)   | fix: one \\| two | adapted  | \`1234567\` | By hand. |
| \`aaaaaaa\` (b)   | Same commit | pending  | — | Question: is it faster? |
| \`bbbbbbb\`       | feat: a thing | adapted  | — | Accepted, not ported yet. |
| \`ccccccc\`       | docs | declined | — | Follows \`ddddddd\`. Read again when it is ported. |
| \`eeeeeee\`       | fix | ported | \`7654321\` | |

| Commit    | Change |
| --------- | ------ |
| \`fffffff\` | Rebrand |
`

const stateOf = (sha: string) => commitState(rowsFor(parseLedger(LEDGER), sha.padEnd(40, "0")))

describe("the upstream ledger", () => {
  test("a commit with a pending part is not settled by its other parts", () => {
    expect(stateOf("aaaaaaa")).toBe("pending")
  })

  test("an accepted commit is settled only once a BunnyTS commit carries it", () => {
    expect(stateOf("bbbbbbb")).toBe("accepted")
    expect(stateOf("eeeeeee")).toBe("settled")
    expect(stateOf("ccccccc")).toBe("settled")
  })

  test("a commit named only in another row's notes, or in another table, is new", () => {
    expect(stateOf("ddddddd")).toBe("new")
    expect(stateOf("fffffff")).toBe("new")
  })

  test("keeps a condition for reading a commit again", () => {
    const again = parseLedger(LEDGER).filter((row) => row.readAgain)
    expect(again.map((row) => row.sha)).toEqual(["ccccccc"])
  })

  test("a commit pending for more than 30 days is overdue", () => {
    const today = new Date("2026-12-31T00:00:00Z")
    expect(isOverdue("pending", "2026-11-30", today)).toBe(true)
    expect(isOverdue("pending", "2026-12-02", today)).toBe(false)
    expect(isOverdue("settled", "2026-01-01", today)).toBe(false)
  })

  test("finds open work on a commit by its short SHA", () => {
    const work = [
      { label: "pull request 1", text: "fix: x (upstream bbbbbbb)" },
      { label: "branch port/ccccccc-x", text: "port/ccccccc-x" },
    ]
    expect(workOn("bbbbbbb".padEnd(40, "0"), work)).toEqual(["pull request 1"])
    expect(workOn("ddddddd".padEnd(40, "0"), work)).toEqual([])
  })

  test("reads every row of the real ledger", async () => {
    const text = await Bun.file(resolve(import.meta.dir, "../../docs/upstream.md")).text()
    const table = text.slice(text.indexOf("| Upstream commit"), text.indexOf("## BunnyTS-only"))
    const lines = table.split("\n").filter((line) => line.startsWith("| `"))
    expect(lines.length).toBeGreaterThan(40)
    expect(parseLedger(text)).toHaveLength(lines.length)
  })
})

describe("reading BunnyTS from an old branch or a linked worktree", () => {
  let folder = ""
  let main = ""
  let linked = ""

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "bunny-upstream-"))
    main = join(folder, "repo")
    linked = join(main, ".worktrees/linked")
    git(folder, "init", "--quiet", "--initial-branch=main", main)
    const commit = async (text: string) => {
      await Bun.write(join(main, "ledger.md"), text)
      git(main, "add", "ledger.md")
      const identity = ["-c", "user.name=test", "-c", "user.email=test@example.com"]
      git(main, ...identity, "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", text)
    }
    await commit("old")
    git(main, "worktree", "add", "--quiet", "-b", "old", linked)
    await commit("new")
  })

  afterAll(() => rm(folder, { recursive: true, force: true }))

  test("takes the file from the ref, not from the checkout", async () => {
    expect(await Bun.file(join(linked, "ledger.md")).text()).toBe("old")
    expect(readAtRef(linked, "main", "ledger.md")).toBe("new")
    expect(pathsAtRef(linked, "main").has("ledger.md")).toBe(true)
  })

  test("finds the main checkout, so every worktree uses the same clone", () => {
    const real = (path: string) => git(path, "rev-parse", "--show-toplevel").trim()
    expect(real(mainCheckout(linked))).toBe(real(main))
    expect(real(mainCheckout(main))).toBe(real(main))
  })
})
