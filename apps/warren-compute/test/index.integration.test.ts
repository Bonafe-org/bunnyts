/**
 * The indexer against a real Warren control plane and PostgreSQL: what a run stores, what
 * a second run leaves alone, and what happens when a run stops half way.
 * Skipped unless WARREN_TEST_DATABASE_URL is set.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { rename, rm } from "node:fs/promises"
import { join } from "node:path"
import { SQL } from "bun"
import { generateToken, hashToken } from "../../warren/src/auth.ts"
import { ensureBootstrapAdmin } from "../../warren/src/bootstrap.ts"
import { startServer, type WarrenServer } from "../../warren/src/http/server.ts"
import { Worker } from "bunny-warren/worker"
import { resetDatabase, until } from "../../warren/test/helpers.ts"
import type { ComputeBackend } from "../src/backend.ts"
import { IndexClient, IndexRequestFailed } from "../src/index/client.ts"
import { indexRepository, type IndexReport } from "../src/index/indexer.ts"
import { NativeBackend } from "../src/native/runner.ts"
import { TypeScriptBackend } from "../src/typescript/backend.ts"
import { INDEX_KIND, INDEX_LABEL, indexHandler } from "../src/worker.ts"
import { commitAll, registryFor, repository, type Workspace, writeFiles } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
const builtBlood = join(
  import.meta.dir,
  "..",
  "blood",
  process.platform === "win32" ? "warren_compute.exe" : "warren_compute",
)
const BLOOD =
  process.env["WARREN_COMPUTE_BLOOD"] ?? (existsSync(builtBlood) ? builtBlood : undefined)

const FILES = {
  "package.json": JSON.stringify({ name: "root", private: true }),
  "README.md": "# Fixture\n",
  ".env": "TOKEN=not-indexed\n",
  "logo.bin": new Uint8Array([0, 1, 2, 3, 0, 255]),
  "src/app.ts": `import { helper } from "./util.ts"\nimport { shared } from "@fx/shared"\nimport "./late.ts"\nexport function createApp() { return helper() + shared }\n`,
  "src/util.ts": `export const helper = () => 1\n`,
  "packages/shared/package.json": JSON.stringify({ name: "@fx/shared", exports: "./src/index.ts" }),
  "packages/shared/src/index.ts": `export const shared = 2\n`,
}

describe.skipIf(DB_URL === undefined)("repository indexer", () => {
  let sql: SQL
  let server: WarrenServer
  let base: string
  const admin = generateToken()
  const realLog = console.log

  async function call(method: string, path: string, token: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: (await res.json()) as any }
  }

  /** A project with an owner, a git repository of `files`, and ways to index and read it. */
  async function setup(files: Record<string, string | Uint8Array> = FILES) {
    const mk = async (kind: string) => {
      const r = await call("POST", "/v1/actors", admin, {
        kind,
        name: `${kind}-${Bun.randomUUIDv7().slice(-12)}`,
      })
      return { id: r.json.actor.id as string, token: r.json.token as string }
    }
    const owner = await mk("human")
    const p = await call("POST", "/v1/projects", owner.token, {
      slug: `ix-${Bun.randomUUIDv7().slice(-12)}`,
      name: "Index",
    })
    const projectId: string = p.json.project.id
    const ws: Workspace = await repository(files)
    commitAll(ws.root, "first")
    let repositoryId = ""

    const index = async (
      extra: {
        full?: boolean
        fetch?: typeof fetch
        backends?: ComputeBackend[]
        token?: string
      } = {},
    ): Promise<IndexReport> => {
      const report = await indexRepository({
        client: new IndexClient({
          url: base,
          token: extra.token ?? owner.token,
          projectId,
          ...(extra.fetch !== undefined && { fetch: extra.fetch }),
        }),
        registry: await registryFor(ws.root, extra.backends),
        root: ws.root,
        name: "fixture",
        ...(extra.full !== undefined && { full: extra.full }),
      })
      repositoryId = report.repositoryId
      return report
    }
    const read = async (what: string) => {
      if (repositoryId === "") {
        const listed = await call("GET", `/v1/projects/${projectId}/repositories`, owner.token)
        repositoryId = listed.json.repositories[0].id
      }
      const r = await call(
        "GET",
        `/v1/projects/${projectId}/repositories/${repositoryId}${what}`,
        owner.token,
      )
      expect(r.status).toBe(200)
      return r.json
    }
    const paths = async (): Promise<string[]> =>
      (await read("/files?limit=500")).files.map((f: { path: string }) => f.path)
    const dependencies = async (path: string) =>
      (await read(`/dependencies?path=${encodeURIComponent(path)}`)).edges.map(
        (e: { specifier: string; kind: string; toPath: string | null }) =>
          `${e.kind} ${e.specifier} -> ${e.toPath ?? "?"}`,
      )
    return {
      ws,
      projectId,
      owner,
      mk,
      index,
      read,
      paths,
      dependencies,
      [Symbol.asyncDispose]: () => ws[Symbol.asyncDispose](),
    }
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    server = startServer({
      sql,
      host: "127.0.0.1",
      port: 0,
      hub: { heartbeatMs: 100, leaseTtlMs: 3000, sweepMs: 100 },
    })
    base = `http://127.0.0.1:${server.port}`
  })

  afterAll(async () => {
    await server?.[Symbol.asyncDispose]()
    await sql?.close()
    console.log = realLog
  })

  test("a first run stores files, declarations and resolved imports", async () => {
    await using s = await setup()
    const report = await s.index()

    expect(report.source).toBe("git")
    expect(report.commit).toMatch(/^[0-9a-f]{40}$/)
    expect(report.branch).toBe("main")
    expect(report.skipped).toEqual({ binary: 1, sensitive: 1, vanished: 0 })
    expect(report.sent).toBe(6)
    expect(report.parsed).toBe(3)
    expect(report.counts).toMatchObject({ files: 6, added: 6, changed: 0, removed: 0 })

    expect(await s.paths()).toEqual([
      "README.md",
      "package.json",
      "packages/shared/package.json",
      "packages/shared/src/index.ts",
      "src/app.ts",
      "src/util.ts",
    ])
    const outline = await s.read("/outline?path=src/app.ts")
    expect(outline.symbols.map((x: any) => [x.name, x.kind, x.exported, x.startLine])).toEqual([
      ["createApp", "function", true, 4],
    ])
    expect(await s.dependencies("src/app.ts")).toEqual([
      "import ./util.ts -> src/util.ts",
      "import @fx/shared -> packages/shared/src/index.ts",
      "import ./late.ts -> ?",
    ])
    const found = await s.read("/symbols?q=createApp")
    expect(found.symbols[0].path).toBe("src/app.ts")
  })

  test("no file content, and nothing from a credentials file, reaches Warren", async () => {
    await using s = await setup()
    const bodies: string[] = []
    await s.index({
      fetch: ((input: RequestInfo | URL, init?: RequestInit) => {
        if (typeof init?.body === "string") bodies.push(init.body)
        return fetch(input, init)
      }) as typeof fetch,
    })
    const everything = bodies.join("\n")
    expect(everything).toContain("createApp")
    expect(everything).not.toContain("not-indexed")
    expect(everything).not.toContain(".env")
    expect(everything).not.toContain("return helper()")
    expect(everything).not.toContain("# Fixture")
  })

  test("a second run reads and sends nothing", async () => {
    await using s = await setup()
    const first = await s.index()
    const second = await s.index()
    expect(second.snapshotId).not.toBe(first.snapshotId)
    expect(second).toMatchObject({ sent: 0, reresolved: 0, parsed: 0, unchanged: 6, batches: 1 })
    expect(second.counts).toMatchObject({
      files: 6,
      added: 0,
      changed: 0,
      removed: 0,
      unchanged: 6,
    })
  })

  test("an edited file is the only one read again", async () => {
    await using s = await setup()
    await s.index()
    await writeFiles(s.ws.root, {
      "src/util.ts": `export const helper = () => 2\nexport const extra = 1\n`,
    })
    const report = await s.index()
    expect(report).toMatchObject({ sent: 1, reresolved: 0, parsed: 1, unchanged: 5 })
    expect(report.counts).toMatchObject({ changed: 1, added: 0, removed: 0 })
    const outline = await s.read("/outline?path=src/util.ts")
    expect(outline.symbols.map((x: any) => x.name)).toEqual(["helper", "extra"])
  })

  test("a new file repairs the import of a file that did not change", async () => {
    await using s = await setup()
    await s.index()
    await writeFiles(s.ws.root, { "src/late.ts": `export const late = true\n` })
    const report = await s.index()
    expect(report).toMatchObject({ sent: 1, reresolved: 1 })
    expect(await s.dependencies("src/app.ts")).toContain("import ./late.ts -> src/late.ts")
    const dependents = await s.read("/dependents?path=src/late.ts")
    expect(dependents.edges.map((e: any) => e.path)).toEqual(["src/app.ts"])
  })

  test("a deleted file leaves the index, and imports of it stop resolving", async () => {
    await using s = await setup()
    await s.index()
    await rm(join(s.ws.root, "src", "util.ts"))
    const report = await s.index()
    expect(report.counts).toMatchObject({ removed: 1, files: 5 })
    expect(report.reresolved).toBe(1)
    expect(await s.paths()).not.toContain("src/util.ts")
    expect(await s.dependencies("src/app.ts")).toContain("import ./util.ts -> ?")
  })

  test("a renamed file moves, and what imported the old path is corrected", async () => {
    await using s = await setup()
    await s.index()
    const before = (await s.read("/files?limit=500")).files.find(
      (f: any) => f.path === "src/util.ts",
    )
    await rename(join(s.ws.root, "src", "util.ts"), join(s.ws.root, "src", "tools.ts"))
    const report = await s.index()
    expect(report.counts).toMatchObject({ added: 1, removed: 1 })
    const after = (await s.read("/files?limit=500")).files
    expect(after.find((f: any) => f.path === "src/tools.ts").hash).toBe(before.hash)
    expect(after.find((f: any) => f.path === "src/util.ts")).toBeUndefined()
    expect(await s.dependencies("src/app.ts")).toContain("import ./util.ts -> ?")
  })

  test("a changed package manifest re-resolves imports of packages", async () => {
    await using s = await setup()
    await s.index()
    await writeFiles(s.ws.root, {
      "packages/shared/package.json": JSON.stringify({
        name: "@fx/shared",
        exports: "./src/other.ts",
      }),
      "packages/shared/src/other.ts": `export const shared = 3\n`,
    })
    const report = await s.index()
    expect(report.reresolved).toBe(1)
    expect(await s.dependencies("src/app.ts")).toContain(
      "import @fx/shared -> packages/shared/src/other.ts",
    )
  })

  test("a tsconfig alias resolves, and changing it corrects files that did not change", async () => {
    await using s = await setup()
    await writeFiles(s.ws.root, {
      "tsconfig.json": `{ "compilerOptions": { "paths": { "~/*": ["./src/*"] } } }`,
      "src/page.ts": `import { helper } from "~/util"\nexport const page = helper()\n`,
      "lib/util.ts": `export const helper = () => 2\n`,
    })
    await s.index()
    expect(await s.dependencies("src/page.ts")).toEqual(["import ~/util -> src/util.ts"])

    await writeFiles(s.ws.root, {
      "tsconfig.json": `{ "compilerOptions": { "paths": { "~/*": ["./lib/*"] } } }`,
    })
    const report = await s.index()
    // Only the config changed. The two files with a non-relative import are sent again.
    expect(report).toMatchObject({ sent: 1, reresolved: 2 })
    expect(await s.dependencies("src/page.ts")).toEqual(["import ~/util -> lib/util.ts"])
  })

  test("--full sends every file again", async () => {
    await using s = await setup()
    await s.index()
    const report = await s.index({ full: true })
    expect(report).toMatchObject({ sent: 6, unchanged: 0 })
    expect(report.counts).toMatchObject({ files: 6, changed: 0, added: 0 })
  })

  test("a run that stops half way resumes, and loses no import correction", async () => {
    await using s = await setup()
    await s.index()
    // `src/late.ts` sorts before `zzz/`, so the first batch stores it and the second fails.
    const many: Record<string, string> = { "src/late.ts": `export const late = true\n` }
    for (let i = 0; i < 230; i++)
      many[`zzz/f${String(i).padStart(3, "0")}.ts`] = `export const v${i} = ${i}\n`
    await writeFiles(s.ws.root, many)

    let batches = 0
    const failing = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/batch") && ++batches === 2) {
        return Promise.reject(new Error("connection lost"))
      }
      return fetch(input, init)
    }) as typeof fetch
    await expect(s.index({ fetch: failing })).rejects.toThrow("connection lost")

    // Half the run is stored, nothing was removed, and the run is still open.
    const status = await s.read("")
    expect(status.building).not.toBeNull()
    const stored = await s.paths()
    expect(stored).toContain("src/app.ts")
    expect(stored.length).toBeGreaterThan(6)
    expect(stored.length).toBeLessThan(6 + 231)

    const resumed = await s.index()
    expect(resumed.snapshotId).toBe(status.building.id)
    // Only what the first attempt did not get to is sent.
    expect(resumed.sent).toBe(6 + 231 - stored.length)
    expect(resumed.reresolved).toBe(1)
    expect(resumed.counts).toMatchObject({ files: 6 + 231 })
    expect((await s.read("")).building).toBeNull()
    expect(await s.dependencies("src/app.ts")).toContain("import ./late.ts -> src/late.ts")
  })

  test("a file whose names look like credentials is stored without them", async () => {
    // Built at run time so this file holds nothing that looks like a credential.
    const lookalike = `wrn_${"abcdefgh".repeat(2)}`
    await using s = await setup({
      "src/ok.ts": `export const fine = 1\n`,
      "src/odd.ts": `export const ${lookalike} = 1\nexport const other = 2\n`,
    })
    const report = await s.index()
    expect(report.withheld).toBe(1)
    expect((await s.read("/outline?path=src/odd.ts")).symbols).toEqual([])
    expect((await s.read("/outline?path=src/ok.ts")).symbols).toHaveLength(1)
  })

  test("an agent cannot index", async () => {
    await using s = await setup()
    const agent = await s.mk("agent")
    await call("PUT", `/v1/projects/${s.projectId}/members/${agent.id}`, s.owner.token, {
      role: "member",
    })
    const failure = await s.index({ token: agent.token }).catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(IndexRequestFailed)
    expect((failure as IndexRequestFailed).status).toBe(403)
    expect((failure as Error).message).not.toContain(agent.token)
  })

  test("a repository.index task runs the indexer as the worker", async () => {
    await using s = await setup()
    const w = await s.mk("worker")
    await call("PUT", `/v1/projects/${s.projectId}/members/${w.id}`, s.owner.token, {
      role: "member",
    })
    await using worker = new Worker({
      url: `${base.replace("http", "ws")}/v1/worker/connect`,
      token: w.token,
      labels: [INDEX_LABEL],
      handlers: {
        [INDEX_KIND]: indexHandler({
          registry: await registryFor(s.ws.root),
          warren: { url: base, token: w.token },
        }),
      },
    })
    await worker.start()
    const submit = async (input: Record<string, unknown>) => {
      const t = await call("POST", `/v1/projects/${s.projectId}/tasks`, s.owner.token, {
        kind: INDEX_KIND,
        requiredLabels: [INDEX_LABEL],
        input,
      })
      expect(t.status).toBe(201)
      const get = async () =>
        (await call("GET", `/v1/projects/${s.projectId}/tasks/${t.json.task.id}`, s.owner.token))
          .json.task
      await until(async () => ["succeeded", "failed"].includes((await get()).state), 15_000)
      return get()
    }

    const done = await submit({ root: s.ws.root, name: "fixture" })
    expect(done.state).toBe("succeeded")
    expect(done.result).toMatchObject({ sent: 6, counts: { files: 6 } })
    expect(await s.paths()).toContain("src/app.ts")

    // A root the worker was not given is refused once, not retried.
    const refused = await submit({ root: s.ws.outside, name: "fixture" })
    expect(refused.state).toBe("failed")
    expect(refused.attempts ?? 1).toBe(1)
    expect(JSON.stringify(refused)).not.toContain("do not read")
    const malformed = await submit({ root: s.ws.root, name: "fixture", surprise: true })
    expect(malformed.state).toBe("failed")
  })

  test.skipIf(BLOOD === undefined)(
    "hashing with the Blood backend stores the same index",
    async () => {
      await using s = await setup()
      const withBlood = await s.index({
        backends: [
          new NativeBackend({ name: "blood", command: [BLOOD!] }),
          new TypeScriptBackend(),
        ],
      })
      expect(withBlood.sent).toBe(6)
      const again = await s.index()
      // TypeScript's hashes agree with the ones Blood produced, so nothing looks changed.
      expect(again).toMatchObject({ sent: 0, unchanged: 6 })
    },
  )
})
