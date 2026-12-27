/**
 * GATE-01: the inferred client, the generated client, and a plain `fetch` see the same API.
 *
 * Everything goes over a real socket. Plain `fetch` is the reference: a client is right when
 * the server gets the same request and the caller gets the same data or error.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import {
  Bunny,
  BunnyError,
  type StandardSchemaV1,
  created,
  noContent,
  notFound,
  ok,
  route,
  toClientManifest,
} from "@bunnyts/core"
import { generateClient } from "../codegen.ts"
import { fetchTransport } from "../transport.ts"
import { type TypedClient, createTypedClient, toRouteTable } from "../typed.ts"

type Json = Readonly<Record<string, unknown>>

/** An object schema that checks its required keys and describes itself, as real libraries do. */
function object<T>(properties: Json, required: readonly string[]): StandardSchemaV1<T, T> {
  const schema = { type: "object", properties, required }
  return {
    "~standard": {
      version: 1,
      vendor: "test",
      validate: (value: unknown) => {
        const input = (value ?? {}) as Json
        const missing = required.filter((key) => input[key] === undefined)
        return missing.length > 0
          ? { issues: missing.map((key) => ({ message: `${key} is required`, path: [key] })) }
          : { value: value as T }
      },
      jsonSchema: { input: () => schema, output: () => schema },
    },
  } as StandardSchemaV1<T, T>
}

const string = { type: "string" }
const strings = { type: "array", items: string }

const router = {
  notes: {
    get: route
      .get("/notes/:id")
      .responses({
        200: object<{ id: string; at: string }>({ id: string, at: string }, ["id", "at"]),
      })
      .handle(({ params }) => {
        if (params.id === "gone") {
          return notFound({ code: "note_missing", message: "No such note" })
        }
        return ok({ id: params.id, at: new Date(0) })
      }),
    search: route
      .get("/notes")
      .query(object<{ q: string; tag?: string | string[] }>({ q: string, tag: strings }, ["q"]))
      .handle(({ query }) => ok({ q: query.q, tags: [query.tag ?? []].flat() })),
    create: route
      .post("/notes")
      .body(object<{ title: string }>({ title: string }, ["title"]))
      .handle(({ body }) => created({ id: "n1", title: body.title })),
    replace: route
      .put("/notes/:id")
      .body(object<{ title: string }>({ title: string }, ["title"]))
      .handle(({ params, body }) => ok({ id: params.id, title: body.title })),
    remove: route.delete("/notes/:id").handle(() => noContent()),
  },
  errors: {
    thrown: route.get("/errors/thrown").handle(() => {
      throw new BunnyError({ status: 409, code: "taken", message: "Name taken", why: "It exists" })
    }),
    crash: route.get("/errors/crash").handle((): { ok: boolean } => {
      throw new Error("secret detail")
    }),
  },
  echo: route
    .get("/echo")
    .handle(({ req }) => ok({ header: req.headers.get("x-trace"), url: new URL(req.url).search })),
  text: route.get("/text").handle(() => new Response("plain text")),
}

interface Input {
  readonly params?: Readonly<Record<string, string | number>>
  readonly query?: Json
  readonly body?: unknown
  readonly headers?: Readonly<Record<string, string>>
}

/** Client method, its input, and the same request written by hand. */
const CASES: readonly (readonly [name: string, input: Input, url: string, init?: RequestInit])[] = [
  ["notes.get", { params: { id: "a1" } }, "/notes/a1"],
  ["notes.get", { params: { id: 42 } }, "/notes/42"],
  ["notes.get", { params: { id: "a/b c?é#%" } }, "/notes/a%2Fb%20c%3F%C3%A9%23%25"],
  ["notes.get", { params: { id: "gone" } }, "/notes/gone"],
  ["notes.search", { query: { q: "a&b=c +" } }, "/notes?q=a%26b%3Dc%20%2B"],
  ["notes.search", { query: { q: "x", tag: ["a", "b"] } }, "/notes?q=x&tag=a&tag=b"],
  ["notes.search", { query: { q: "x", tag: undefined } }, "/notes?q=x"],
  ["notes.search", { query: {} }, "/notes"],
  ["notes.create", { body: { title: "Olá" } }, "/notes", json("POST", { title: "Olá" })],
  ["notes.create", { body: {} }, "/notes", json("POST", {})],
  [
    "notes.replace",
    { params: { id: "n1" }, body: { title: "New" } },
    "/notes/n1",
    json("PUT", { title: "New" }),
  ],
  ["notes.remove", { params: { id: "n1" } }, "/notes/n1", { method: "DELETE" }],
  ["errors.thrown", {}, "/errors/thrown"],
  ["errors.crash", {}, "/errors/crash"],
  ["echo", { headers: { "x-trace": "t1" } }, "/echo", { headers: { "x-trace": "t1" } }],
  ["text", {}, "/text"],
]

function json(method: string, body: unknown): RequestInit {
  return { method, body: JSON.stringify(body), headers: { "content-type": "application/json" } }
}

type Outcome = { readonly data: unknown } | { readonly status: number; readonly error: unknown }
type Method = (input: Input) => Promise<unknown>

/** The outcome a client should report, read from the raw response. */
async function byHand(url: string, init?: RequestInit): Promise<Outcome> {
  const response = await fetch(url, init)
  const text = await response.text()
  const isJson = response.headers.get("content-type")?.includes("json") ?? false
  const data: unknown = text === "" ? undefined : isJson ? JSON.parse(text) : text
  if (response.ok) return { data }
  const { code, message, why } = ((data as { error?: Json }).error ?? data) as Json
  return { status: response.status, error: { code, message, why } }
}

async function byClient(client: unknown, name: string, input: Input): Promise<Outcome> {
  const method = name.split(".").reduce((node, key) => (node as Json)[key], client) as Method
  try {
    return { data: await method(input) }
  } catch (e) {
    const { status, code, message, why } = e as { status: number } & Json
    return { status, error: { code, message, why } }
  }
}

let server: ReturnType<typeof Bun.serve>
let dir = ""
let inferred: TypedClient<typeof router>
let generated: unknown

beforeAll(async () => {
  const app = new Bunny().router(router).build()
  server = Bun.serve({ port: 0, fetch: (req) => app.fetch(req) })
  const transport = fetchTransport({ baseUrl: server.url.origin })
  // The table goes through JSON, as it does on its way to a browser.
  const table: unknown = JSON.parse(JSON.stringify(toRouteTable(router)))
  inferred = createTypedClient<typeof router>(transport, table as typeof router)

  // Inside the package, so the generated import of `@bunnyts/client` resolves.
  dir = await mkdtemp(join(import.meta.dir, "generated-"))
  const out = generateClient({ manifest: toClientManifest(app) })
  await Bun.write(join(dir, "client.js"), out.runtime)
  await Bun.write(join(dir, "client.d.ts"), out.declaration)
  const module = (await import(join(dir, "client.js"))) as {
    build(opts: { transport: typeof transport }): unknown
  }
  generated = module.build({ transport })
})
afterAll(async () => {
  await server.stop(true)
  await rm(dir, { recursive: true, force: true })
})

describe("clients agree with the server", () => {
  const cases = CASES.map((entry, i) => [i, entry[0], entry] as const)
  test.each(cases)("%i %s", async (_, name, [, input, url, init]) => {
    const expected = await byHand(`${server.url.origin}${url}`, init)
    expect(await byClient(inferred, name, input)).toEqual(expected)
    expect(await byClient(generated, name, input)).toEqual(expected)
  })

  test("every route has a case", () => {
    const names = Object.entries(router).flatMap(([key, node]) =>
      "path" in node ? [key] : Object.keys(node).map((inner) => `${key}.${inner}`),
    )
    expect([...new Set(CASES.map(([name]) => name))].sort()).toEqual(names.sort())
  })

  test("a crash doesn't tell the client why", async () => {
    expect(JSON.stringify(await byClient(inferred, "errors.crash", {}))).not.toContain("secret")
  })

  test("a declared response has the same type in both clients", async () => {
    await Bun.write(
      join(dir, "check.ts"),
      `import type { api } from "./client.js"
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
export async function check(client: typeof api): Promise<void> {
  const note = await client.notes.get({ params: { id: "a" } })
  const same: Equal<typeof note, { id: string; at: string }> = true
  void same
}
export const input: Parameters<typeof api.notes.create>[0] = { body: { title: "x" } }
// @ts-expect-error the body needs a title
export const wrong: Parameters<typeof api.notes.create>[0] = { body: {} }
// @ts-expect-error the path needs an id
export const missing: Parameters<typeof api.notes.get>[0] = {}
`,
    )
    const proc = Bun.spawnSync([process.execPath, "check", "--no-script", join(dir, "check.ts")], {
      cwd: join(import.meta.dir, "../.."),
    })
    expect(`${proc.stdout}${proc.stderr}`).toContain("No type errors")
    // The same calls on the inferred client, checked with this file.
    const note: Awaited<ReturnType<typeof inferred.notes.get>> = { id: "a", at: "b" }
    expect(note.id).toBe("a")
  })
})
