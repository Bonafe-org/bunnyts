/** The repository index against a real PostgreSQL. Skipped without WARREN_TEST_DATABASE_URL. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { createApp } from "../src/http/app.ts"
import { MAX_FILES_PER_REPOSITORY, MAX_REPOSITORIES_PER_PROJECT } from "../src/repository/domain.ts"
import { resetDatabase, SAMPLE_SECRETS } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]

const sha = (text: string): string => new Bun.CryptoHasher("sha256").update(text).digest("hex")

interface Sym {
  name: string
  kind: string
  exported: boolean
  startLine: number
  endLine: number
  signatureHash?: string
}
const sym = (name: string, startLine: number, extra: Partial<Sym> = {}): Sym => ({
  name,
  kind: "function",
  exported: true,
  startLine,
  endLine: startLine + 2,
  ...extra,
})
/** An import of another file of the repository. */
const to = (toPath: string, kind = "import") => ({
  specifier: `./${toPath}`,
  kind,
  toPath,
})
/** A file as an indexer sends it. `version` stands for its content. */
const file = (path: string, version = "1", symbols: Sym[] = [], edges: unknown[] = []) => ({
  path,
  hash: sha(`${path}@${version}`),
  bytes: 100,
  language: "typescript",
  symbols,
  edges,
})

describe.skipIf(DB_URL === undefined)("repository index", () => {
  let sql: SQL
  let app: (req: Request) => Promise<Response>
  const admin = generateToken()
  const realLog = console.log

  async function call(method: string, path: string, token: string, body?: unknown) {
    const res = await app(
      new Request(`http://w${path}`, {
        method,
        headers: { authorization: `Bearer ${token}` },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    )
    return { status: res.status, json: (await res.json()) as any }
  }

  async function actor(kind: string) {
    const r = await call("POST", "/v1/actors", admin, {
      kind,
      name: `${kind}-${Bun.randomUUIDv7().slice(-12)}`,
    })
    return { id: r.json.actor.id as string, token: r.json.token as string }
  }

  /** A project with a human owner, a service that indexes, an agent and a reader. */
  async function project() {
    const owner = await actor("human")
    const indexer = await actor("service")
    const agent = await actor("agent")
    const reader = await actor("human")
    const p = await call("POST", "/v1/projects", owner.token, {
      slug: `r-${Bun.randomUUIDv7().slice(-12)}`,
      name: "R",
    })
    const id: string = p.json.project.id
    const path = `/v1/projects/${id}`
    for (const a of [indexer, agent]) {
      await call("PUT", `${path}/members/${a.id}`, owner.token, {
        role: "member",
      })
    }
    await call("PUT", `${path}/members/${reader.id}`, owner.token, {
      role: "reader",
    })
    const created = await call("POST", `${path}/repositories`, indexer.token, {
      name: "main",
    })
    const rid: string = created.json.repository.id
    const repo = `${path}/repositories/${rid}`
    const start = (body: unknown = {}, token = indexer.token) =>
      call("POST", `${repo}/snapshots`, token, body)
    const batch = (sid: string, body: unknown, token = indexer.token) =>
      call("POST", `${repo}/snapshots/${sid}/batch`, token, body)
    const complete = (sid: string, token = indexer.token) =>
      call("POST", `${repo}/snapshots/${sid}/complete`, token)
    const abandon = (sid: string, token = indexer.token) =>
      call("POST", `${repo}/snapshots/${sid}/abandon`, token)
    const get = (suffix: string, token = reader.token) => call("GET", `${repo}${suffix}`, token)
    return {
      id,
      path,
      rid,
      repo,
      owner,
      indexer,
      agent,
      reader,
      start,
      batch,
      complete,
      abandon,
      get,
      /** One whole run: start, one batch, complete. Returns the completed snapshot. */
      run: async (files: unknown[], unchanged: string[] = [], startBody: unknown = {}) => {
        const sid: string = (await start(startBody)).json.snapshot.id
        const sent = await batch(sid, { files, unchanged })
        expect(sent.status).toBe(200)
        return (await complete(sid)).json.snapshot
      },
      paths: async () =>
        ((await get("/files?limit=500")).json.files as any[]).map((f) => f.path as string),
      indexed: async () =>
        ((await call("GET", `${path}/events?limit=500`, owner.token)).json.events as any[])
          .map((e) => e.envelope)
          .filter((e) => e.type === "warren.repository.indexed"),
      rows: async (table: "repo_file" | "repo_symbol" | "repo_edge") =>
        Number(
          (
            (await sql`
              SELECT count(*) AS n FROM ${sql(table)} WHERE repository_id = ${rid}`) as any[]
          )[0].n,
        ),
    }
  }

  beforeAll(async () => {
    console.log = () => {}
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    app = createApp({ sql })
  })

  afterAll(async () => {
    await sql?.close()
    console.log = realLog
  })

  describe("ingest", () => {
    test("creating a repository twice returns the same one; a project may have several", async () => {
      const p = await project()
      const again = await call("POST", `${p.path}/repositories`, p.owner.token, { name: "main" })
      expect([again.status, again.json.repository.id]).toEqual([200, p.rid])
      const other = await call("POST", `${p.path}/repositories`, p.indexer.token, { name: "docs" })
      expect(other.status).toBe(201)
      expect(other.json.repository).toMatchObject({
        name: "docs",
        projectId: p.id,
        createdBy: p.indexer.id,
      })
      const list = await call("GET", `${p.path}/repositories`, p.reader.token)
      expect(list.json.repositories.map((r: any) => r.name)).toEqual(["docs", "main"])
      const bad = await call("POST", `${p.path}/repositories`, p.owner.token, {
        name: "Not OK",
      })
      expect(bad.status).toBe(422)
    })

    test("a run stores files, symbols and edges, and completing it records one event", async () => {
      const p = await project()
      const started = await p.start({ commit: "493eb82", branch: "main" })
      expect(started.status).toBe(201)
      expect(started.json.snapshot).toMatchObject({
        state: "building",
        commit: "493eb82",
        branch: "main",
        startedBy: p.indexer.id,
        counts: null,
      })
      const sid = started.json.snapshot.id
      const sent = await p.batch(sid, {
        files: [
          file("src/a.ts", "1", [sym("alpha", 1), sym("beta", 10)], [to("src/b.ts")]),
          file("src/b.ts", "1", [sym("gamma", 1)], [{ specifier: "zod", kind: "import" }]),
          file("src/c.ts"),
        ],
      })
      expect(sent.json.accepted).toEqual({
        files: 3,
        unchanged: 0,
        unknown: [],
      })
      const done = await p.complete(sid)
      expect(done.status).toBe(200)
      expect(done.json.snapshot).toMatchObject({
        id: sid,
        state: "complete",
        counts: {
          files: 3,
          symbols: 3,
          edges: 2,
          added: 3,
          changed: 0,
          removed: 0,
          unchanged: 0,
        },
      })
      expect(done.json.snapshot.finishedAt).not.toBeNull()
      const events = await p.indexed()
      expect(events).toHaveLength(1)
      expect(events[0].payload).toEqual({
        repositoryId: p.rid,
        snapshotId: sid,
        commit: "493eb82",
        files: { added: 3, changed: 0, removed: 0, unchanged: 0 },
      })
      expect(events[0].actor.id).toBe(p.indexer.id)
    })

    test("completing twice changes nothing and appends no second event", async () => {
      const p = await project()
      const first = await p.run([file("a.ts")])
      const again = await p.complete(first.id)
      expect(again.status).toBe(200)
      expect(again.json.snapshot).toEqual(first)
      expect(await p.indexed()).toHaveLength(1)
    })

    test("starting while a run is building returns that run", async () => {
      const p = await project()
      const first = await p.start({ commit: "aaaaaaa" })
      const second = await p.start({ commit: "bbbbbbb" }, p.owner.token)
      expect([first.status, second.status]).toEqual([201, 200])
      expect(second.json.snapshot.id).toBe(first.json.snapshot.id)
      // It records what is being indexed now, and who started it first.
      expect(second.json.snapshot).toMatchObject({
        commit: "bbbbbbb",
        startedBy: p.indexer.id,
      })
      await p.complete(first.json.snapshot.id)
      const third = await p.start()
      expect(third.status).toBe(201)
      expect(third.json.snapshot.id).not.toBe(first.json.snapshot.id)
    })

    test("sending the same batch twice leaves the same state", async () => {
      const p = await project()
      const sid = (await p.start()).json.snapshot.id
      const body = {
        files: [
          file("a.ts", "1", [sym("one", 1), sym("two", 5)], [to("b.ts"), to("c.ts", "type")]),
          file("b.ts", "1", [sym("three", 1)]),
        ],
        unchanged: ["a.ts"],
      }
      const state = async () => ({
        files: (await p.get("/files")).json,
        a: (await p.get("/outline?path=a.ts")).json,
        b: (await p.get("/outline?path=b.ts")).json,
        edges: (await p.get("/dependencies?path=a.ts")).json,
        counts: [await p.rows("repo_file"), await p.rows("repo_symbol"), await p.rows("repo_edge")],
      })
      expect((await p.batch(sid, body)).status).toBe(200)
      const before = await state()
      expect(before.counts).toEqual([2, 3, 2])
      expect((await p.batch(sid, body)).status).toBe(200)
      expect(await state()).toEqual(before)
      expect((await p.complete(sid)).json.snapshot.counts).toMatchObject({
        added: 2,
        changed: 0,
      })
    })

    test("a batch replaces a file's symbols and edges", async () => {
      const p = await project()
      await p.run([file("a.ts", "1", [sym("old", 1), sym("kept", 5)], [to("b.ts")]), file("b.ts")])
      const next = await p.run([file("a.ts", "2", [sym("kept", 3)], [])], ["b.ts"])
      expect(next.counts).toMatchObject({
        files: 2,
        symbols: 1,
        edges: 0,
        added: 0,
        changed: 1,
        removed: 0,
        unchanged: 1,
      })
      const outline = (await p.get("/outline?path=a.ts")).json
      expect(outline.symbols.map((s: any) => [s.name, s.startLine])).toEqual([["kept", 3]])
      expect(outline.file.hash).toBe(sha("a.ts@2"))
      expect((await p.get("/dependents?path=b.ts")).json.edges).toEqual([])
    })

    test("a second identical run reports everything unchanged", async () => {
      const p = await project()
      const files = [file("a.ts", "1", [sym("one", 1)], [to("b.ts")]), file("b.ts")]
      await p.run(files)
      const indexedAt = (await p.get("/outline?path=a.ts")).json.file.indexedAt
      const byPath = await p.run([], ["a.ts", "b.ts"])
      expect(byPath.counts).toMatchObject({
        files: 2,
        added: 0,
        changed: 0,
        removed: 0,
        unchanged: 2,
      })
      // An indexer that sends every file in full with the same hashes changes nothing either.
      const inFull = await p.run(files)
      expect(inFull.counts).toMatchObject({
        added: 0,
        changed: 0,
        removed: 0,
        unchanged: 2,
      })
      expect((await p.get("/outline?path=a.ts")).json.file.indexedAt).toBe(indexedAt)
      const events = await p.indexed()
      expect(events.map((e) => e.payload.files.unchanged)).toEqual([0, 2, 2])
    })

    test("an interrupted run leaves the previous index intact, and resuming finishes it", async () => {
      const p = await project()
      const first = await p.run(
        [
          file("a.ts", "1", [sym("alpha", 1)], [to("b.ts")]),
          file("b.ts", "1", [sym("beta", 1)]),
          file("c.ts", "1", [sym("gamma", 1)], [to("b.ts")]),
        ],
        [],
        { commit: "1111111" },
      )
      const read = async () => ({
        files: (await p.get("/files")).json.files.filter((f: any) => f.path !== "d.ts"),
        a: (await p.get("/outline?path=a.ts")).json,
        b: (await p.get("/outline?path=b.ts")).json,
        c: (await p.get("/outline?path=c.ts")).json,
        dependents: (await p.get("/dependents?path=b.ts")).json,
        impact: (await p.get("/impact?path=b.ts")).json,
        search: (await p.get("/symbols?q=a")).json,
      })
      const before = await read()

      // The next run meets a new file, marks one as unchanged, and dies. c.ts was deleted
      // on disk, but the run never got as far as saying so.
      const sid = (await p.start({ commit: "2222222" })).json.snapshot.id
      await p.batch(sid, {
        files: [file("d.ts", "1", [], [to("b.ts")])],
        unchanged: ["a.ts"],
      })
      expect(await read()).toEqual({
        ...before,
        dependents: {
          edges: [...before.dependents.edges, { path: "d.ts", ...to("b.ts") }],
          truncated: false,
        },
        impact: {
          ...before.impact,
          files: [...before.impact.files, { path: "d.ts", distance: 1 }],
        },
      })
      expect(await p.paths()).toEqual(["a.ts", "b.ts", "c.ts", "d.ts"])
      const status = (await p.get("")).json
      expect(status.lastComplete).toMatchObject({
        id: first.id,
        commit: "1111111",
      })
      expect(status.building).toMatchObject({
        id: sid,
        commit: "2222222",
        state: "building",
      })
      expect(await p.indexed()).toHaveLength(1)

      // Resuming gets the same run back, and completing it is what removes c.ts.
      const resumed = await p.start({ commit: "2222222" })
      expect([resumed.status, resumed.json.snapshot.id]).toEqual([200, sid])
      await p.batch(sid, { unchanged: ["b.ts"] })
      const done = (await p.complete(sid)).json.snapshot
      expect(done.counts).toMatchObject({
        files: 3,
        added: 1,
        changed: 0,
        removed: 1,
        unchanged: 2,
      })
      expect(await p.paths()).toEqual(["a.ts", "b.ts", "d.ts"])
      expect((await p.get("")).json).toMatchObject({
        lastComplete: { id: sid },
        building: null,
      })
    })

    test("completion removes unseen files with their symbols and edges", async () => {
      const p = await project()
      await p.run([
        file("keep.ts", "1", [sym("kept", 1)]),
        file("gone.ts", "1", [sym("lost", 1), sym("alsoLost", 9)], [to("keep.ts"), to("keep.ts")]),
      ])
      expect([await p.rows("repo_symbol"), await p.rows("repo_edge")]).toEqual([3, 2])
      const next = await p.run([], ["keep.ts"])
      expect(next.counts).toMatchObject({
        files: 1,
        symbols: 1,
        edges: 0,
        removed: 1,
        unchanged: 1,
      })
      expect([
        await p.rows("repo_file"),
        await p.rows("repo_symbol"),
        await p.rows("repo_edge"),
      ]).toEqual([1, 1, 0])
      expect((await p.get("/outline?path=gone.ts")).status).toBe(404)
      expect((await p.get("/symbols?q=lost")).json.symbols).toEqual([])
      expect((await p.get("/dependents?path=keep.ts")).json.edges).toEqual([])
    })

    test("a rename shows as the old path gone and the new one present", async () => {
      const p = await project()
      await p.run([
        file("old/name.ts", "1", [sym("moved", 1)]),
        file("user.ts", "1", [], [to("old/name.ts")]),
      ])
      const renamed = {
        ...file("new/name.ts", "1", [sym("moved", 1)]),
        hash: sha("old/name.ts@1"),
      }
      const next = await p.run([renamed, file("user.ts", "2", [], [to("new/name.ts")])])
      expect(next.counts).toMatchObject({
        added: 1,
        changed: 1,
        removed: 1,
        unchanged: 0,
      })
      expect(await p.paths()).toEqual(["new/name.ts", "user.ts"])
      expect((await p.get("/outline?path=old/name.ts")).status).toBe(404)
      expect((await p.get("/symbols?q=moved")).json.symbols.map((s: any) => s.path)).toEqual([
        "new/name.ts",
      ])
      expect((await p.get("/dependents?path=old/name.ts")).json.edges).toEqual([])
      expect((await p.get("/dependents?path=new/name.ts")).json.edges).toHaveLength(1)
    })

    test("abandoning deletes nothing, and a run that is not building takes no batch", async () => {
      const p = await project()
      const first = await p.run([file("a.ts", "1", [sym("alpha", 1)]), file("b.ts")])
      const sid = (await p.start()).json.snapshot.id
      await p.batch(sid, { files: [file("c.ts")] })
      const abandoned = await p.abandon(sid)
      expect(abandoned.json.snapshot).toMatchObject({
        state: "abandoned",
        counts: null,
      })
      expect(abandoned.json.snapshot.finishedAt).not.toBeNull()
      expect((await p.abandon(sid)).json.snapshot).toEqual(abandoned.json.snapshot)
      expect(await p.paths()).toEqual(["a.ts", "b.ts", "c.ts"])
      expect((await p.get("")).json).toMatchObject({
        lastComplete: { id: first.id },
        building: null,
      })

      for (const closed of [sid, first.id]) {
        const refused = await p.batch(closed, { files: [file("late.ts")] })
        expect([refused.status, refused.json.error.code]).toEqual([409, "snapshot_not_building"])
      }
      expect((await p.complete(sid)).status).toBe(409)
      expect((await p.abandon(first.id)).status).toBe(409)
      expect(await p.paths()).toEqual(["a.ts", "b.ts", "c.ts"])
      expect(await p.indexed()).toHaveLength(1)
      // The next run starts fresh and decides what is gone.
      const next = await p.start()
      expect(next.status).toBe(201)
      expect((await p.batch(next.json.snapshot.id, { unchanged: ["a.ts", "b.ts"] })).status).toBe(
        200,
      )
      expect((await p.complete(next.json.snapshot.id)).json.snapshot.counts.removed).toBe(1)
    })

    test("an unchanged path the index does not have is reported, not stored", async () => {
      const p = await project()
      await p.run([file("a.ts")])
      const sid = (await p.start()).json.snapshot.id
      const sent = await p.batch(sid, {
        unchanged: ["zz.ts", "a.ts", "never.ts", "zz.ts"],
      })
      expect(sent.json.accepted).toEqual({
        files: 0,
        unchanged: 4,
        unknown: ["never.ts", "zz.ts"],
      })
      expect(await p.paths()).toEqual(["a.ts"])
    })
  })

  describe("reads", () => {
    test("files come in path order, with a cursor and a prefix", async () => {
      const p = await project()
      const names = [
        "src/b.ts",
        "src/a.ts",
        "Zed.ts",
        "lib/x.ts",
        "src_old/a.ts",
        "srcXold/a.ts",
        "a%b/c.ts",
      ]
      await p.run(names.map((n) => file(n)))
      // Bytewise order, whatever the database's locale.
      const sorted = [
        "Zed.ts",
        "a%b/c.ts",
        "lib/x.ts",
        "src/a.ts",
        "src/b.ts",
        "srcXold/a.ts",
        "src_old/a.ts",
      ]
      expect(await p.paths()).toEqual(sorted)
      const first = (await p.get("/files?limit=3")).json
      expect(first.files.map((f: any) => f.path)).toEqual(sorted.slice(0, 3))
      expect(first.next).toBe("lib/x.ts")
      expect(first.files[0]).toEqual({
        path: "Zed.ts",
        hash: sha("Zed.ts@1"),
        bytes: 100,
        language: "typescript",
        indexedAt: expect.any(String),
      })
      const second = (await p.get(`/files?limit=3&after=${encodeURIComponent(first.next)}`)).json
      expect(second.files.map((f: any) => f.path)).toEqual(sorted.slice(3, 6))
      const last = (await p.get(`/files?limit=3&after=${encodeURIComponent(second.next)}`)).json
      expect(last.files.map((f: any) => f.path)).toEqual(sorted.slice(6))
      expect(last.next).toBeNull()

      const under = async (prefix: string) =>
        ((await p.get(`/files?prefix=${encodeURIComponent(prefix)}`)).json.files as any[]).map(
          (f) => f.path,
        )
      expect(await under("src/")).toEqual(["src/a.ts", "src/b.ts"])
      // `_` and `%` in a prefix are characters, not wildcards.
      expect(await under("src_")).toEqual(["src_old/a.ts"])
      expect(await under("a%")).toEqual(["a%b/c.ts"])
      expect(await under("%")).toEqual([])
      expect((await p.get(`/files?prefix=${"p".repeat(1025)}`)).status).toBe(422)

      const containing = async (text: string, more = "") =>
        (
          (await p.get(`/files?contains=${encodeURIComponent(text)}${more}`)).json.files as any[]
        ).map((f) => f.path)
      // Anywhere in the path, whatever the case.
      expect(await containing("zed")).toEqual(["Zed.ts"])
      expect(await containing("OLD/")).toEqual(["srcXold/a.ts", "src_old/a.ts"])
      expect(await containing("a.ts", "&prefix=src/")).toEqual(["src/a.ts"])
      // Text, not a pattern.
      expect(await containing("%")).toEqual(["a%b/c.ts"])
      expect(await containing("_")).toEqual(["src_old/a.ts"])
      expect(await containing("s%a")).toEqual([])
      expect((await p.get(`/files?contains=${"c".repeat(201)}`)).status).toBe(422)
      // The page size has a maximum.
      expect((await p.get("/files?limit=100000")).status).toBe(200)
      expect((await p.get("/files?limit=1&prefix=src/")).json.next).toBe("src/a.ts")
    })

    test("symbol search ranks exact, then prefix, then substring, and filters", async () => {
      const p = await project()
      await p.run([
        file("a.ts", "1", [
          sym("parseRoute", 1),
          sym("route", 10),
          sym("Route", 20, { kind: "class" }),
          sym("routeTable", 30, { kind: "variable", exported: false }),
        ]),
        file("b.ts", "1", [sym("route", 5, { exported: false }), sym("unrelated", 9)]),
      ])
      const search = async (q: string) =>
        ((await p.get(`/symbols?${q}`)).json.symbols as any[]).map((s) => `${s.name}@${s.path}`)
      expect(await search("q=route")).toEqual([
        "route@a.ts",
        "route@b.ts",
        "Route@a.ts",
        "routeTable@a.ts",
        "parseRoute@a.ts",
      ])
      expect(await search("q=Route")).toEqual([
        "Route@a.ts",
        "route@a.ts",
        "route@b.ts",
        "routeTable@a.ts",
        "parseRoute@a.ts",
      ])
      expect(await search("q=route&kind=class")).toEqual(["Route@a.ts"])
      expect(await search("q=route&exported=true")).toEqual([
        "route@a.ts",
        "Route@a.ts",
        "parseRoute@a.ts",
      ])
      expect(await search("q=route&exported=false")).toEqual(["route@b.ts", "routeTable@a.ts"])
      expect(await search("q=route&limit=2")).toEqual(["route@a.ts", "route@b.ts"])
      expect(await search("q=nothing")).toEqual([])
      const one = (await p.get("/symbols?q=unrelated")).json.symbols[0]
      expect(one).toEqual({
        path: "b.ts",
        name: "unrelated",
        kind: "function",
        exported: true,
        startLine: 9,
        endLine: 11,
        signatureHash: null,
      })
      expect((await p.get("/symbols")).status).toBe(422)
      expect((await p.get("/symbols?q=")).status).toBe(422)
      expect((await p.get(`/symbols?q=${"q".repeat(201)}`)).status).toBe(422)
      expect((await p.get("/symbols?q=route&kind=macro")).status).toBe(422)
      expect((await p.get("/symbols?q=route&exported=maybe")).status).toBe(422)
    })

    test("LIKE wildcards in a search are matched as characters", async () => {
      const p = await project()
      await p.run([
        file("a.ts", "1", [
          sym("get_user", 1),
          sym("getXuser", 2),
          sym("rate%", 3),
          sym("rateLimit", 4),
          sym("back\\slash", 5),
        ]),
      ])
      const names = async (q: string) =>
        ((await p.get(`/symbols?q=${encodeURIComponent(q)}`)).json.symbols as any[]).map(
          (s) => s.name,
        )
      expect(await names("get_user")).toEqual(["get_user"])
      expect(await names("_")).toEqual(["get_user"])
      expect(await names("%")).toEqual(["rate%"])
      expect(await names("rate%")).toEqual(["rate%"])
      expect(await names("\\")).toEqual(["back\\slash"])
      expect(await names("rate")).toEqual(["rate%", "rateLimit"])
    })

    test("an outline lists a file's symbols in line order with its hash", async () => {
      const p = await project()
      const hash = sha("signature")
      await p.run([
        file("a.ts", "1", [
          sym("last", 40),
          sym("first", 1, { kind: "interface", signatureHash: hash }),
          sym("inner", 12, { kind: "method", exported: false }),
          sym("outer", 12, { kind: "class", endLine: 30 }),
        ]),
        file("empty.ts"),
      ])
      const outline = (await p.get("/outline?path=a.ts")).json
      expect(outline.file).toMatchObject({
        path: "a.ts",
        hash: sha("a.ts@1"),
        bytes: 100,
      })
      expect(Number.isNaN(Date.parse(outline.file.indexedAt))).toBe(false)
      // Line order; two on one line keep the order the indexer sent.
      expect(outline.symbols.map((s: any) => s.name)).toEqual(["first", "inner", "outer", "last"])
      expect(outline.symbols[0]).toMatchObject({
        kind: "interface",
        signatureHash: hash,
      })
      expect((await p.get("/outline?path=empty.ts")).json.symbols).toEqual([])
      expect((await p.get("/outline?path=missing.ts")).status).toBe(404)
      expect((await p.get("/outline")).status).toBe(422)
      for (const bad of ["../a.ts", "/a.ts", "a\\b.ts"]) {
        expect((await p.get(`/outline?path=${encodeURIComponent(bad)}`)).status).toBe(422)
      }
    })

    test("dependencies and dependents follow the import edges", async () => {
      const p = await project()
      await p.run([
        file(
          "a.ts",
          "1",
          [],
          [
            { specifier: "zod", kind: "import" },
            to("b.ts"),
            to("b.ts", "type"),
            to("c.ts", "dynamic"),
          ],
        ),
        file("b.ts", "1", [], [to("c.ts", "reexport")]),
        file("c.ts"),
      ])
      // In the order written; a package has no target.
      expect((await p.get("/dependencies?path=a.ts")).json.edges).toEqual([
        { path: "a.ts", specifier: "zod", kind: "import", toPath: null },
        { path: "a.ts", ...to("b.ts") },
        { path: "a.ts", ...to("b.ts", "type") },
        { path: "a.ts", ...to("c.ts", "dynamic") },
      ])
      expect((await p.get("/dependencies?path=c.ts")).json.edges).toEqual([])
      expect((await p.get("/dependencies?path=missing.ts")).status).toBe(404)
      expect((await p.get("/dependents?path=c.ts")).json).toEqual({
        edges: [
          { path: "a.ts", ...to("c.ts", "dynamic") },
          { path: "b.ts", ...to("c.ts", "reexport") },
        ],
        truncated: false,
      })
      expect((await p.get("/dependents?path=c.ts&limit=1")).json).toEqual({
        edges: [{ path: "a.ts", ...to("c.ts", "dynamic") }],
        truncated: true,
      })
      expect((await p.get("/dependents?path=a.ts")).json.edges).toEqual([])
      expect((await p.get("/dependents?path=..")).status).toBe(422)
    })

    test("impact walks dependents to a depth, with distances, and survives cycles", async () => {
      const p = await project()
      // f0 <- f1 <- ... <- f8 in a chain, f8 <- f0 closing a cycle, and a shortcut f5 -> f0.
      const chain = Array.from({ length: 9 }, (_, i) =>
        file(
          `f${i}.ts`,
          "1",
          [],
          i === 0 ? [to("f8.ts")] : i === 5 ? [to("f4.ts"), to("f0.ts")] : [to(`f${i - 1}.ts`)],
        ),
      )
      await p.run([...chain, file("self.ts", "1", [], [to("self.ts")])])
      const impact = async (q: string) => (await p.get(`/impact?${q}`)).json
      // Default depth 3. f5 is one step away by its shortcut, so f6 and f7 are nearer too.
      expect(await impact("path=f0.ts")).toEqual({
        depth: 3,
        files: [
          { path: "f1.ts", distance: 1 },
          { path: "f5.ts", distance: 1 },
          { path: "f2.ts", distance: 2 },
          { path: "f6.ts", distance: 2 },
          { path: "f3.ts", distance: 3 },
          { path: "f7.ts", distance: 3 },
        ],
        truncated: false,
      })
      expect((await impact("path=f0.ts&depth=1")).files.map((f: any) => f.path)).toEqual([
        "f1.ts",
        "f5.ts",
      ])
      // The maximum is 6: the whole cycle is reached once, and the file itself is left out.
      const deep = await impact("path=f0.ts&depth=99")
      expect(deep.depth).toBe(6)
      expect(deep.files).toEqual([
        { path: "f1.ts", distance: 1 },
        { path: "f5.ts", distance: 1 },
        { path: "f2.ts", distance: 2 },
        { path: "f6.ts", distance: 2 },
        { path: "f3.ts", distance: 3 },
        { path: "f7.ts", distance: 3 },
        { path: "f4.ts", distance: 4 },
        { path: "f8.ts", distance: 4 },
      ])
      // Depth without the shortcut: f1 is 6 steps from f4 going round, f3 is not reached.
      const round = await impact("path=f4.ts&depth=6")
      expect(round.files.at(-1)).toEqual({ path: "f1.ts", distance: 6 })
      expect(round.files.map((f: any) => f.path)).not.toContain("f3.ts")
      // The row limit cuts the list and says so.
      expect(await impact("path=f0.ts&depth=6&limit=3")).toEqual({
        depth: 6,
        files: [
          { path: "f1.ts", distance: 1 },
          { path: "f5.ts", distance: 1 },
          { path: "f2.ts", distance: 2 },
        ],
        truncated: true,
      })
      expect(await impact("path=self.ts")).toEqual({
        depth: 3,
        files: [],
        truncated: false,
      })
      expect(await impact("path=unknown.ts")).toEqual({
        depth: 3,
        files: [],
        truncated: false,
      })
      expect((await p.get("/impact")).status).toBe(422)
    })

    test("duplicate candidates are exported symbols sharing a name and signature in several files", async () => {
      const p = await project()
      const same = sha("(value: string) => string")
      const other = sha("(value: number) => string")
      await p.run([
        file("a.ts", "1", [
          sym("slugify", 1, { signatureHash: same }),
          sym("twice", 5, { signatureHash: same }),
          sym("twice", 9, { signatureHash: same }),
        ]),
        file("b.ts", "1", [
          sym("slugify", 1, { signatureHash: same }),
          sym("hidden", 3, { signatureHash: same, exported: false }),
          sym("clamp", 7, { signatureHash: other }),
        ]),
        file("c.ts", "1", [
          sym("slugify", 1, { signatureHash: other }),
          sym("hidden", 3, { signatureHash: same, exported: false }),
          sym("clamp", 7, { signatureHash: other }),
          sym("unhashed", 9),
        ]),
        file("d.ts", "1", [
          sym("slugify", 1, { signatureHash: same }),
          sym("clamp", 7, { signatureHash: other }),
          sym("unhashed", 9),
        ]),
      ])
      // Most files first, then by name. Not: another signature, unexported, unhashed, or
      // twice in one file.
      expect((await p.get("/duplicates")).json.duplicates).toEqual([
        {
          name: "clamp",
          signatureHash: other,
          fileCount: 3,
          paths: ["b.ts", "c.ts", "d.ts"],
        },
        {
          name: "slugify",
          signatureHash: same,
          fileCount: 3,
          paths: ["a.ts", "b.ts", "d.ts"],
        },
      ])
      expect((await p.get("/duplicates?limit=1")).json.duplicates.map((d: any) => d.name)).toEqual([
        "clamp",
      ])
    })

    test("status says what the index reflects and whether a run is in progress", async () => {
      const p = await project()
      expect((await p.get("")).json).toEqual({
        repository: {
          id: p.rid,
          projectId: p.id,
          name: "main",
          createdBy: p.indexer.id,
          createdAt: expect.any(String),
        },
        lastComplete: null,
        building: null,
      })
      await p.run([file("a.ts")], [], { commit: "1111111" })
      const latest = await p.run([file("a.ts", "2")], [], {
        commit: "2222222",
        branch: "main",
      })
      const sid = (await p.start({ commit: "3333333" })).json.snapshot.id
      const status = (await p.get("")).json
      expect(status.lastComplete).toEqual(latest)
      expect(status.lastComplete).toMatchObject({
        commit: "2222222",
        branch: "main",
        counts: { files: 1, added: 0, changed: 1 },
      })
      expect(status.building).toMatchObject({
        id: sid,
        commit: "3333333",
        counts: null,
      })
    })
  })

  describe("access", () => {
    test("an agent cannot write, whatever its role", async () => {
      const p = await project()
      await call("PUT", `${p.path}/members/${p.agent.id}`, p.owner.token, {
        role: "owner",
      })
      const sid = (await p.start()).json.snapshot.id
      const refused = [
        await call("POST", `${p.path}/repositories`, p.agent.token, {
          name: "mine",
        }),
        await p.start({}, p.agent.token),
        await p.batch(sid, { files: [file("planted.ts")] }, p.agent.token),
        await p.complete(sid, p.agent.token),
        await p.abandon(sid, p.agent.token),
      ]
      expect(refused.map((r) => r.status)).toEqual([403, 403, 403, 403, 403])
      expect(refused[2]!.json.error.code).toBe("forbidden")
      expect(await p.paths()).toEqual([])
      expect((await p.get("")).json.building.state).toBe("building")
      expect(
        (await call("GET", `${p.path}/repositories`, p.owner.token)).json.repositories,
      ).toHaveLength(1)
      // It reads like any member.
      expect((await p.get("", p.agent.token)).status).toBe(200)
      expect((await p.get("/files", p.agent.token)).status).toBe(200)
    })

    test("humans, services and workers with a write role can write", async () => {
      const p = await project()
      const worker = await actor("worker")
      await call("PUT", `${p.path}/members/${worker.id}`, p.owner.token, {
        role: "member",
      })
      for (const token of [p.owner.token, p.indexer.token, worker.token]) {
        const sid = (await p.start({}, token)).json.snapshot.id
        expect((await p.batch(sid, { files: [file("a.ts")] }, token)).status).toBe(200)
        expect((await p.complete(sid, token)).status).toBe(200)
      }
    })

    test("a reader reads everything and writes nothing", async () => {
      const p = await project()
      await p.run([file("a.ts", "1", [sym("alpha", 1)])])
      const sid = (await p.start()).json.snapshot.id
      const refused = [
        await call("POST", `${p.path}/repositories`, p.reader.token, {
          name: "mine",
        }),
        await p.start({}, p.reader.token),
        await p.batch(sid, { files: [file("planted.ts")] }, p.reader.token),
        await p.complete(sid, p.reader.token),
        await p.abandon(sid, p.reader.token),
      ]
      expect(refused.map((r) => r.status)).toEqual([403, 403, 403, 403, 403])
      expect(await p.paths()).toEqual(["a.ts"])
      for (const suffix of [
        "",
        "/files",
        "/symbols?q=alpha",
        "/outline?path=a.ts",
        "/dependencies?path=a.ts",
        "/dependents?path=a.ts",
        "/impact?path=a.ts",
        "/duplicates",
      ]) {
        expect((await p.get(suffix, p.reader.token)).status).toBe(200)
      }
    })

    test("someone outside the project is refused before anything is looked up", async () => {
      const p = await project()
      await p.run([file("a.ts")])
      const outsider = await actor("human")
      const sid = (await p.start()).json.snapshot.id
      const attempts = [
        await call("GET", `${p.path}/repositories`, outsider.token),
        await call("POST", `${p.path}/repositories`, outsider.token, {
          name: "mine",
        }),
        await p.get("", outsider.token),
        await p.get("/files", outsider.token),
        await p.get("/symbols?q=a", outsider.token),
        await p.get("/outline?path=a.ts", outsider.token),
        await p.get("/impact?path=a.ts", outsider.token),
        await p.batch(sid, { files: [file("planted.ts")] }, outsider.token),
        await p.complete(sid, outsider.token),
        // An id that does not exist answers the same way, so it says nothing.
        await call("GET", `${p.path}/repositories/${Bun.randomUUIDv7()}`, outsider.token),
      ]
      expect(attempts.map((r) => r.status)).toEqual(Array(attempts.length).fill(403))
      expect(await p.paths()).toEqual(["a.ts"])
    })

    test("a repository of another project is not found", async () => {
      const p = await project()
      const q = await project()
      await q.run([file("secret.ts", "1", [sym("hidden", 1)], [to("secret.ts")])])
      const sid = (await q.start()).json.snapshot.id
      // p's owner, a member of p only, addresses q's repository through p.
      const foreign = `${p.path}/repositories/${q.rid}`
      const attempts = [
        await call("GET", foreign, p.owner.token),
        await call("GET", `${foreign}/files`, p.owner.token),
        await call("GET", `${foreign}/symbols?q=hidden`, p.owner.token),
        await call("GET", `${foreign}/outline?path=secret.ts`, p.owner.token),
        await call("GET", `${foreign}/dependencies?path=secret.ts`, p.owner.token),
        await call("GET", `${foreign}/dependents?path=secret.ts`, p.owner.token),
        await call("GET", `${foreign}/impact?path=secret.ts`, p.owner.token),
        await call("GET", `${foreign}/duplicates`, p.owner.token),
        await call("POST", `${foreign}/snapshots`, p.owner.token, {}),
        await call("POST", `${foreign}/snapshots/${sid}/batch`, p.owner.token, {
          files: [file("planted.ts")],
        }),
        await call("POST", `${foreign}/snapshots/${sid}/complete`, p.owner.token),
        await call("POST", `${foreign}/snapshots/${sid}/abandon`, p.owner.token),
      ]
      expect(attempts.map((r) => r.status)).toEqual(Array(attempts.length).fill(404))
      expect(await q.paths()).toEqual(["secret.ts"])
      expect((await q.get("")).json.building.id).toBe(sid)

      // A snapshot of another repository, even one of the same project, is not found.
      const own = (await p.start()).json.snapshot.id
      const other = (
        await call("POST", `${p.path}/repositories`, p.owner.token, {
          name: "other",
        })
      ).json.repository.id
      const crossed = await call(
        "POST",
        `${p.path}/repositories/${other}/snapshots/${own}/batch`,
        p.owner.token,
        { files: [file("planted.ts")] },
      )
      expect(crossed.status).toBe(404)
      expect((await p.batch(sid, { files: [file("planted.ts")] })).status).toBe(404)
      expect(await p.paths()).toEqual([])
    })

    test("unknown ids, routes and methods are not found", async () => {
      const p = await project()
      const sid = (await p.start()).json.snapshot.id
      const t = p.indexer.token
      const attempts = [
        await call("GET", `${p.path}/repositories/not-a-uuid`, t),
        await call("GET", `${p.path}/repositories/${Bun.randomUUIDv7()}`, t),
        await call("GET", `${p.repo}/nothing`, t),
        await call("GET", `${p.repo}/files/extra`, t),
        await call("DELETE", p.repo, t),
        await call("GET", `${p.repo}/snapshots`, t),
        await call("POST", `${p.repo}/snapshots/not-a-uuid/batch`, t, {}),
        await call("POST", `${p.repo}/snapshots/${Bun.randomUUIDv7()}/batch`, t, {}),
        await call("POST", `${p.repo}/snapshots/${sid}/unknown`, t, {}),
        await call("POST", `${p.repo}/snapshots/${sid}/batch/extra`, t, {}),
      ]
      expect(attempts.map((r) => r.status)).toEqual(Array(attempts.length).fill(404))
    })
  })

  describe("bounds", () => {
    test("a batch that is too large or malformed is refused and stores nothing", async () => {
      const p = await project()
      const sid = (await p.start()).json.snapshot.id
      const many = <T>(n: number, make: (i: number) => T): T[] =>
        Array.from({ length: n }, (_, i) => make(i))
      const base = file("a.ts")
      const refused: [string, unknown][] = [
        ["too many files", { files: many(201, (i) => file(`f${i}.ts`)) }],
        ["too many unchanged", { unchanged: many(2001, (i) => `u${i}.ts`) }],
        ["too many symbols", { files: [{ ...base, symbols: many(2001, (i) => sym("s", i + 1)) }] }],
        [
          "too many edges",
          {
            files: [
              {
                ...base,
                edges: many(501, () => ({ specifier: "zod", kind: "import" })),
              },
            ],
          },
        ],
        ["long symbol name", { files: [{ ...base, symbols: [sym("n".repeat(201), 1)] }] }],
        [
          "long specifier",
          {
            files: [
              {
                ...base,
                edges: [{ specifier: "s".repeat(501), kind: "import" }],
              },
            ],
          },
        ],
        ["long path", { files: [file(`${"d/".repeat(512)}a.ts`)] }],
        ["parent path", { files: [file("../outside.ts")] }],
        ["absolute path", { files: [file("/etc/passwd")] }],
        ["backslash path", { files: [file("src\\a.ts")] }],
        ["drive path", { files: [file("C:/a.ts")] }],
        ["unchanged parent path", { unchanged: ["a/../../b.ts"] }],
        ["edge leaving the repository", { files: [{ ...base, edges: [to("../../other/x.ts")] }] }],
        ["short hash", { files: [{ ...base, hash: "abc123" }] }],
        ["upper-case hash", { files: [{ ...base, hash: "AB".repeat(32) }] }],
        ["negative size", { files: [{ ...base, bytes: -1 }] }],
        [
          "unknown symbol kind",
          { files: [{ ...base, symbols: [sym("s", 1, { kind: "macro" })] }] },
        ],
        [
          "unknown edge kind",
          {
            files: [{ ...base, edges: [{ specifier: "x", kind: "require" }] }],
          },
        ],
        ["lines out of order", { files: [{ ...base, symbols: [sym("s", 9, { endLine: 3 })] }] }],
        ["file contents", { files: [{ ...base, content: "export const a = 1" }] }],
        [
          "symbol text",
          {
            files: [
              {
                ...base,
                symbols: [{ ...sym("s", 1), text: "function s() {}" }],
              },
            ],
          },
        ],
        ["the same path twice", { files: [base, base] }],
        ["unknown field", { files: [], extra: true }],
      ]
      for (const [what, body] of refused) {
        const r = await p.batch(sid, body)
        expect([what, r.status, r.json.error.code]).toEqual([what, 422, "invalid_body"])
      }
      const notJson = await app(
        new Request(`http://w${p.repo}/snapshots/${sid}/batch`, {
          method: "POST",
          headers: { authorization: `Bearer ${p.indexer.token}` },
          body: "{not json",
        }),
      )
      expect(notJson.status).toBe(400)
      const huge = await p.batch(sid, {
        unchanged: many(400, (i) => `${"x".repeat(1000)}${i}.ts`),
      })
      expect([huge.status, huge.json.error.code]).toEqual([413, "too_large"])
      expect([
        await p.rows("repo_file"),
        await p.rows("repo_symbol"),
        await p.rows("repo_edge"),
      ]).toEqual([0, 0, 0])
      // The largest batch that is allowed goes in.
      const full = await p.batch(sid, {
        files: [
          {
            ...base,
            symbols: many(2000, (i) => sym("s", i + 1)),
            edges: many(500, () => to("a.ts")),
          },
        ],
      })
      expect(full.status).toBe(200)
      expect([await p.rows("repo_symbol"), await p.rows("repo_edge")]).toEqual([2000, 500])
    })

    test("a snapshot's commit and branch are bounded", async () => {
      const p = await project()
      for (const body of [
        { commit: "not a commit" },
        { commit: "f".repeat(65) },
        { branch: "b".repeat(201) },
        { branch: "two\nlines" },
        { note: "unknown field" },
      ]) {
        expect((await p.start(body)).status).toBe(422)
      }
      expect((await p.get("")).json.building).toBeNull()
    })

    test("a repository holds a bounded number of files", async () => {
      const p = await project()
      const sid = (await p.start()).json.snapshot.id
      await p.batch(sid, { files: [file("a.ts")] })
      await sql`
        INSERT INTO repo_file (repository_id, path, content_hash, bytes, language,
                               snapshot_id, added_in, changed_in)
        SELECT ${p.rid}::uuid, 'gen/' || g, repeat('0', 64), 0, 'text',
               ${sid}::uuid, ${sid}::uuid, ${sid}::uuid
        FROM generate_series(1, ${MAX_FILES_PER_REPOSITORY - 2}) g`
      // One more fits; two do not; replacing a file that is there always does.
      const over = await p.batch(sid, { files: [file("b.ts"), file("c.ts")] })
      expect([over.status, over.json.error.code]).toEqual([422, "too_many_files"])
      expect((await p.batch(sid, { files: [file("b.ts")] })).status).toBe(200)
      expect((await p.batch(sid, { files: [file("c.ts")] })).status).toBe(422)
      expect((await p.batch(sid, { files: [file("a.ts", "2"), file("gen/1", "2")] })).status).toBe(
        200,
      )
      expect(await p.rows("repo_file")).toBe(MAX_FILES_PER_REPOSITORY)
    }, 60_000)

    test("a project holds a bounded number of repositories", async () => {
      const p = await project()
      await sql`
        INSERT INTO repository (id, project_id, name, created_by)
        SELECT gen_random_uuid(), ${p.id}::uuid, 'gen-' || g, ${p.owner.id}::uuid
        FROM generate_series(1, ${MAX_REPOSITORIES_PER_PROJECT - 1}) g`
      const over = await call("POST", `${p.path}/repositories`, p.owner.token, {
        name: "one-more",
      })
      expect([over.status, over.json.error.code]).toEqual([422, "too_many_repositories"])
      // Naming one that exists is still answered.
      const again = await call("POST", `${p.path}/repositories`, p.owner.token, { name: "main" })
      expect(again.status).toBe(200)
      // The list is bounded like every other.
      const list = await call("GET", `${p.path}/repositories?limit=7`, p.owner.token)
      expect(list.json.repositories).toHaveLength(7)
    })

    test("a credential anywhere in a body is refused and nothing is stored", async () => {
      const p = await project()
      const sid = (await p.start()).json.snapshot.id
      const leaks: unknown[] = [
        {
          files: [{ ...file("a.ts"), symbols: [sym(SAMPLE_SECRETS.github, 1)] }],
        },
        {
          files: [
            {
              ...file("a.ts"),
              edges: [{ specifier: SAMPLE_SECRETS.urlPassword, kind: "import" }],
            },
          ],
        },
        { files: [file(`keys/${SAMPLE_SECRETS.aws}.ts`)] },
        {
          files: [file("ok.ts")],
          unchanged: [`${SAMPLE_SECRETS.anthropic}.ts`],
        },
      ]
      for (const body of leaks) {
        const r = await p.batch(sid, body)
        expect([r.status, r.json.error.code]).toEqual([422, "secret_detected"])
        expect(JSON.stringify(r.json)).not.toContain(SAMPLE_SECRETS.github)
      }
      const named = await call("POST", `${p.repo}/snapshots`, p.indexer.token, {
        branch: SAMPLE_SECRETS.slack,
      })
      expect(named.json.error.code).toBe("secret_detected")
      expect([
        await p.rows("repo_file"),
        await p.rows("repo_symbol"),
        await p.rows("repo_edge"),
      ]).toEqual([0, 0, 0])
      expect((await p.get("")).json.building.branch).toBeNull()
    })
  })
})
