/**
 * E10 — context selection from the repository index. See docs/experiments/E10-context-selection.md.
 * Usage: WARREN_TEST_DATABASE_URL=... bun experiments/e10-context-selection.ts <repository root> [--content]
 *
 * With `--content`, selection may also search file contents through `code.search`.
 *
 * Wipes the database it is given, indexes the repository into it, and asks a fixed set
 * of questions whose answering files are labelled below. No model is called.
 */
import { realpath, stat } from "node:fs/promises"
import { join, resolve } from "node:path"
import { SQL } from "bun"
import { ComputeRegistry } from "../../warren-compute/src/backend.ts"
import { contentSearch } from "../../warren-compute/src/content-search.ts"
import { IndexClient } from "../../warren-compute/src/index/client.ts"
import { indexRepository } from "../../warren-compute/src/index/indexer.ts"
import { TypeScriptBackend } from "../../warren-compute/src/typescript/backend.ts"
import { selectContext } from "../../warren-langgraph/src/context.ts"
import { indexReader } from "../../warren-langgraph/src/index-reader.ts"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { startServer } from "../src/http/server.ts"
import { resetDatabase } from "../test/helpers.ts"

const out = (o: unknown): void => void process.stdout.write(`${JSON.stringify(o)}\n`)

/** `named`: the question contains a name from the code. `plain`: it does not. */
const QUESTIONS: readonly { kind: "named" | "plain"; ask: string; files: readonly string[] }[] = [
  {
    kind: "named",
    ask: "What does executionAllows permit an execution credential to call?",
    files: ["apps/warren/src/auth.ts"],
  },
  {
    kind: "named",
    ask: "How does FailedAuthLimiter decide to block an address?",
    files: ["apps/warren/src/http/throttle.ts"],
  },
  {
    kind: "named",
    ask: "How does submitBatch replace the symbols of a file?",
    files: ["apps/warren/src/repository/store.ts"],
  },
  {
    kind: "named",
    ask: "Which paths does resolveInside refuse?",
    files: ["apps/warren-compute/src/paths.ts"],
  },
  {
    kind: "named",
    ask: "How does ComputeRegistry pick a backend and record a fallback?",
    files: ["apps/warren-compute/src/backend.ts"],
  },
  {
    kind: "named",
    ask: "Which headers does clientIp trust?",
    files: ["packages/core/src/http/client-ip.ts"],
  },
  {
    kind: "named",
    ask: "How does timingSafeEqualStr compare two strings?",
    files: ["packages/core/src/security/hash.ts"],
  },
  {
    kind: "named",
    ask: "What does langGraphHandler do before the first model call?",
    files: ["apps/warren-langgraph/src/adapter.ts"],
  },
  {
    kind: "named",
    ask: "How does appendEvent put an event in the outbox?",
    files: ["apps/warren/src/events/publish.ts"],
  },
  {
    kind: "named",
    ask: "What does parseSource read from a TypeScript file?",
    files: ["apps/warren-compute/src/index/parse.ts"],
  },
  {
    kind: "plain",
    ask: "Where are failed logins throttled per client address?",
    files: ["apps/warren/src/http/throttle.ts"],
  },
  {
    kind: "plain",
    ask: "How are events relayed from the outbox to the broker?",
    files: ["apps/warren/src/events/relay.ts"],
  },
  {
    kind: "plain",
    ask: "How is budget reserved and a hard limit enforced?",
    files: ["apps/warren/src/governor/budget.ts"],
  },
  {
    kind: "plain",
    ask: "How are model calls paced against provider rate limits?",
    files: ["apps/warren/src/governor/scheduler.ts"],
  },
  {
    kind: "plain",
    ask: "How do worker heartbeats and lease expiry work?",
    files: ["apps/warren/src/workers/hub.ts", "apps/warren/src/tasks/store.ts"],
  },
  {
    kind: "plain",
    ask: "How are database migrations applied in order?",
    files: ["apps/warren/src/db/migrate.ts"],
  },
  {
    kind: "plain",
    ask: "How are credentials masked before they are logged or stored?",
    files: ["apps/warren/src/secrets.ts"],
  },
  {
    kind: "plain",
    ask: "How does mounting a sub-app keep its scoped guards?",
    files: ["packages/core/src/runtime/sub-app.ts"],
  },
  {
    kind: "plain",
    ask: "How is a native compute program started with an empty environment?",
    files: ["apps/warren-compute/src/native/runner.ts"],
  },
  {
    kind: "plain",
    ask: "How does the indexer turn an import specifier into a file?",
    files: ["apps/warren-compute/src/index/resolve.ts"],
  },
]
const BUDGETS = [500, 1000, 2000, 4000]

const root = await realpath(resolve(process.argv[2] ?? "."))
const databaseUrl = process.env["WARREN_TEST_DATABASE_URL"]
if (databaseUrl === undefined) throw new Error("set WARREN_TEST_DATABASE_URL to a scratch database")

console.log = () => {}
const sql = new SQL(databaseUrl)
await resetDatabase(sql)
const admin = generateToken()
await ensureBootstrapAdmin(sql, hashToken(admin))
await using server = startServer({
  sql,
  host: "127.0.0.1",
  port: 0,
  rate: { perMinute: 1_000_000 },
})
const base = `http://127.0.0.1:${server.port}`
const post = async (path: string, token: string, body: unknown) =>
  (await (
    await fetch(`${base}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    })
  ).json()) as any
const owner = await post("/v1/actors", admin, { kind: "human", name: "e9" })
const projectId: string = (await post("/v1/projects", owner.token, { slug: "e9", name: "E10" }))
  .project.id

const registry = new ComputeRegistry({ backends: [new TypeScriptBackend()], roots: [root] })
await registry.refresh()
const indexed = await indexRepository({
  client: new IndexClient({ url: base, token: owner.token, projectId }),
  registry,
  root,
  name: "subject",
})
out({
  indexed: {
    files: indexed.counts.files,
    symbols: indexed.counts.symbols,
    edges: indexed.counts.edges,
    commit: indexed.commit,
  },
})

for (const question of QUESTIONS) {
  for (const file of question.files) await stat(join(root, file)) // a label must name a real file
}
const wholeTokens = async (paths: readonly string[]): Promise<number> => {
  let total = 0
  for (const path of paths) total += Math.ceil((await stat(join(root, path))).size / 4)
  return total
}

const reader = indexReader({
  warren: { baseUrl: base },
  repository: "subject",
  access: () => ({ token: owner.token, projectId }),
})

const content = process.argv.includes("--content") ? contentSearch({ registry, root }) : undefined
out({ contentSearch: content !== undefined })

for (const budget of BUDGETS) {
  const rows: {
    kind: string
    recall: number
    selected: number
    required: number
    wholeSelected: number
    ms: number
  }[] = []
  for (const question of QUESTIONS) {
    const started = performance.now()
    const selection = await selectContext(reader, {
      query: question.ask,
      budget: { maxInputTokens: budget },
      ...(content !== undefined && { content }),
    })
    const ms = performance.now() - started
    const chosen = selection.files.map((file) => file.path)
    const found = question.files.filter((file) => chosen.includes(file))
    const row = {
      kind: question.kind,
      recall: found.length / question.files.length,
      selected: selection.tokensSelected,
      required: await wholeTokens(question.files),
      wholeSelected: selection.tokensSelected + selection.tokensAvoided,
      ms,
    }
    rows.push(row)
    if (budget === 2000) {
      out({
        budget,
        kind: question.kind,
        ask: question.ask,
        recall: row.recall,
        rank: question.files.map((file) => chosen.indexOf(file) + 1),
        files: chosen.length,
        tokensSelected: row.selected,
        tokensRequiredWhole: row.required,
        first: chosen[0] ?? null,
      })
    }
  }
  const summary = (kind: string | null) => {
    const of = rows.filter((row) => kind === null || row.kind === kind)
    const sum = (pick: (row: (typeof rows)[number]) => number) =>
      of.reduce((total, row) => total + pick(row), 0)
    return {
      questions: of.length,
      fullyAnswered: of.filter((row) => row.recall === 1).length,
      meanRecall: Math.round((sum((row) => row.recall) / of.length) * 100) / 100,
      meanTokensSelected: Math.round(sum((row) => row.selected) / of.length),
      meanTokensRequiredWhole: Math.round(sum((row) => row.required) / of.length),
      meanTokensSelectedFilesWhole: Math.round(sum((row) => row.wholeSelected) / of.length),
      meanMs: Math.round(sum((row) => row.ms) / of.length),
    }
  }
  out({ budget, all: summary(null), named: summary("named"), plain: summary("plain") })
}
await sql.close()
