#!/usr/bin/env bun
/**
 * GATE: `@bunnyts/client` works in a Node.js project that has neither Bun nor the server's code.
 *
 *   bun run tools/integration-node.ts
 *
 * Builds and packs the client, installs the tarball with npm into an empty project, and runs
 * that project with `node` against a BunnyTS server in this process. The project gets what a
 * separate team would get: the generated `client.js` + `client.d.ts`, and the route table as JSON.
 */

import { strict as assert } from "node:assert"
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, join, resolve } from "node:path"
import {
  Bunny,
  type StandardSchemaV1,
  notFound,
  ok,
  route,
  sse,
  toClientManifest,
} from "../packages/core/src/index.ts"
import { generateClient } from "../packages/client/src/codegen.ts"
import { toRouteTable } from "../packages/client/src/index.ts"
import { buildClient } from "./build-client.ts"
import { step } from "./integration.ts"

const ROOT = resolve(import.meta.dir, "..")

function noteSchema(): StandardSchemaV1<{ id: string; title: string }> {
  const schema = {
    type: "object",
    properties: { id: { type: "string" }, title: { type: "string" } },
    required: ["id", "title"],
  }
  return {
    "~standard": {
      version: 1,
      vendor: "test",
      validate: (value: unknown) => ({ value: value as { id: string; title: string } }),
      jsonSchema: { input: () => schema, output: () => schema },
    },
  } as StandardSchemaV1<{ id: string; title: string }>
}

/** What the server saw, for the checks the client can't make by itself. */
const seen = { slowAborted: false }

const router = {
  notes: {
    get: route
      .get("/notes/:id")
      .responses({ 200: noteSchema() })
      .handle(({ params }) =>
        params.id === "gone"
          ? notFound({ code: "note_missing", message: "No such note" })
          : ok({ id: params.id, title: "First" }),
      ),
  },
  whoami: route
    .get("/whoami")
    .handle(({ req }) => ok({ authorization: req.headers.get("authorization") })),
  upload: route.post("/upload").handle(async ({ body }) => {
    assert(body instanceof FormData)
    const file = body.get("file")
    assert(file instanceof Blob)
    return ok({ bytes: file.size, text: await file.text() })
  }),
  slow: route.get("/slow").handle(async ({ req }) => {
    req.signal.addEventListener("abort", () => {
      seen.slowAborted = true
    })
    await Bun.sleep(10_000)
    return ok({ done: true })
  }),
  events: route.get("/events").handle(() =>
    sse(
      (async function* () {
        for (const n of [1, 2, 3]) yield { data: String(n), event: "tick" }
      })(),
    ),
  ),
}

const CHECK_MJS = `
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { ClientError, createTypedClient, fetchTransport, subscribe } from "@bunnyts/client"
import { queryOptions } from "@bunnyts/client/tanstack-query"
import { build } from "./client.js"

const baseUrl = process.argv[2]
assert.equal(typeof Bun, "undefined", "this must run on Node")
const routes = JSON.parse(await readFile(new URL("./routes.json", import.meta.url), "utf8"))

let token = "one"
const transport = fetchTransport({ baseUrl, headers: async () => ({ authorization: "Bearer " + token }) })
const api = createTypedClient(transport, routes)
const generated = build({ transport })

const checks = {
  async "typed call"() {
    assert.deepEqual(await api.notes.get({ params: { id: "a1" } }), { id: "a1", title: "First" })
    assert.deepEqual(await generated.notes.get({ params: { id: "a1" } }), { id: "a1", title: "First" })
  },
  async "headers are read for each request"() {
    assert.deepEqual(await api.whoami(), { authorization: "Bearer one" })
    token = "two"
    assert.deepEqual(await api.whoami(), { authorization: "Bearer two" })
  },
  async "an HTTP error has its status and code"() {
    const failure = await api.notes.get({ params: { id: "gone" } }).catch((e) => e)
    assert.equal(failure.status, 404)
    assert.equal(failure.code, "note_missing")
    const safe = await api.notes.get.safe({ params: { id: "gone" } })
    assert.equal(safe.ok, false)
    assert(safe.error instanceof ClientError)
    assert.equal(safe.error.is(404), true)
  },
  async "a signal cancels the request"() {
    const controller = new AbortController()
    const pending = api.slow({ signal: controller.signal }).catch((e) => e)
    setTimeout(() => controller.abort(), 100)
    const from = Date.now()
    const failure = await pending
    assert.equal(failure.name, "AbortError")
    assert(Date.now() - from < 5000, "the call returned when aborted, not when the server answered")
  },
  async "a file upload"() {
    const body = new FormData()
    body.set("file", new Blob(["hello from node"], { type: "text/plain" }), "hello.txt")
    assert.deepEqual(await api.upload({ body }), { bytes: 15, text: "hello from node" })
  },
  async "server-sent events"() {
    const events = []
    for await (const event of subscribe("/events", { baseUrl })) events.push(event)
    assert.deepEqual(events.map((e) => [e.type, e.data]), [["tick", "1"], ["tick", "2"], ["tick", "3"]])
  },
  async "query options"() {
    const options = queryOptions(api.notes.get, { params: { id: "a1" } })
    assert.deepEqual(options.queryKey.slice(0, 3), ["bunny", "GET", "/notes/:id"])
    assert.deepEqual(await options.queryFn(), { id: "a1", title: "First" })
  },
}

for (const [name, check] of Object.entries(checks)) {
  await check()
  console.log("ok " + name)
}
`

const CHECK_TS = `
import { fetchTransport } from "@bunnyts/client"
import { build } from "./client.js"

const api = build({ transport: fetchTransport({ baseUrl: "http://localhost" }) })
export async function check(): Promise<string> {
  const note = await api.notes.get({ params: { id: "a1" } })
  // @ts-expect-error a note has no such field
  note.missing
  return note.title
}
`

const TSCONFIG = {
  compilerOptions: {
    target: "ES2022",
    lib: ["ES2022", "DOM", "DOM.Iterable"],
    module: "nodenext",
    moduleResolution: "nodenext",
    strict: true,
    noEmit: true,
    // The package's own declarations are part of what is being checked.
    skipLibCheck: false,
    types: [],
  },
  files: ["check.ts"],
}

async function run(command: readonly string[], cwd: string): Promise<string> {
  const child = Bun.spawn([...command], {
    cwd,
    env: { ...process.env, PATH },
    stdout: "pipe",
    stderr: "pipe",
  })
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  if (code !== 0) throw new Error(`${command.join(" ")} exited with ${code}\n${stdout}\n${stderr}`)
  return stdout
}

/** `bun run` puts a `node` that is Bun first on PATH, which would make this gate test nothing. */
const PATH = (process.env.PATH ?? "")
  .split(delimiter)
  .filter((dir) => !/bun-node/.test(dir))
  .join(delimiter)

function tool(name: string): string {
  const path = Bun.which(name, { PATH })
  assert(path, `${name} is not on PATH`)
  return path
}

const work = await mkdtemp(join(tmpdir(), "bunny-node-"))
const project = join(work, "project")
const app = new Bunny().router(router).build()
const server = Bun.serve({ port: 0, idleTimeout: 30, fetch: (req) => app.fetch(req) })

try {
  let tarball = ""
  await step("build and pack the client", async () => {
    const built = join(work, "client")
    await buildClient(built)
    await run([process.execPath, "pm", "pack", "--destination", work], built)
    const packed = (await readdir(work)).find((name) => name.endsWith(".tgz"))
    assert(packed, "no tarball was written")
    tarball = join(work, packed)
  })

  await step("install it with npm into an empty project", async () => {
    await Bun.write(
      join(project, "package.json"),
      JSON.stringify({ name: "consumer", private: true, type: "module" }),
    )
    await run([tool("npm"), "install", "--no-audit", "--no-fund", tarball], project)
    const generated = generateClient({ manifest: toClientManifest(app) })
    await writeFile(join(project, "client.js"), generated.runtime)
    await writeFile(join(project, "client.d.ts"), generated.declaration)
    await writeFile(join(project, "routes.json"), JSON.stringify(toRouteTable(router)))
    await writeFile(join(project, "check.mjs"), CHECK_MJS)
    await writeFile(join(project, "check.ts"), CHECK_TS)
    await writeFile(join(project, "tsconfig.json"), JSON.stringify(TSCONFIG))
  })

  await step("its types check without Bun's or the server's", async () => {
    await run([process.execPath, "x", "tsc", "-p", join(project, "tsconfig.json")], ROOT)
  })

  await step("it runs on Node", async () => {
    const version = (await run([tool("node"), "--version"], project)).trim()
    const output = await run([tool("node"), "check.mjs", server.url.origin], project)
    console.log(output.trimEnd().replace(/^/gm, `    ${version} `))
    assert.equal(output.match(/^ok /gm)?.length, 7)
    assert.equal(seen.slowAborted, true, "the server saw the cancelled request end")
  })
} finally {
  await server.stop(true)
  await rm(work, { recursive: true, force: true })
}
