import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { toRouteTable } from "@bunnyts/client"
import { ORIGINS, createApi, createRouter } from "../src/api.ts"
import { openStore } from "../src/store.ts"

const token = "t".repeat(32)
const store = openStore(":memory:")
const app = createApi({ token, store })

const call = (path: string, headers: Record<string, string>, init: RequestInit = {}) =>
  app.fetch(new Request(`http://127.0.0.1${path}`, { ...init, headers }))

describe("api", () => {
  const authorization = `Bearer ${token}`

  test("needs the token, from any caller", async () => {
    expect((await call("/notes", {})).status).toBe(401)
    expect((await call("/notes", { authorization: "Bearer nope" })).status).toBe(401)
    expect((await call("/notes", { authorization })).status).toBe(200)
  })

  test("refuses other web pages, even with the token", async () => {
    const other = await call("/notes", { authorization, origin: "https://example.com" })
    expect(other.status).toBe(403)
    expect(other.headers.get("access-control-allow-origin")).toBeNull()
  })

  test.each(ORIGINS)("answers the UI at %s, preflight included", async (origin) => {
    const preflight = await call(
      "/notes",
      { origin, "access-control-request-method": "POST" },
      { method: "OPTIONS" },
    )
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get("access-control-allow-origin")).toBe(origin)
    const res = await call("/notes", { authorization, origin })
    expect(res.headers.get("access-control-allow-origin")).toBe(origin)
  })

  test("checks a note, then keeps it", async () => {
    const add = (title: string) =>
      call(
        "/notes",
        { authorization, "content-type": "application/json" },
        { method: "POST", body: JSON.stringify({ title }) },
      )
    expect((await add(" ")).status).toBe(400)
    expect((await add("First")).status).toBe(201)
    expect(await (await call("/notes", { authorization })).json()).toMatchObject([
      { title: "First" },
    ])
  })

  test("the UI's route table is up to date (else run `bun run routes`)", async () => {
    const table: unknown = await Bun.file(new URL("../ui/routes.json", import.meta.url)).json()
    expect(table).toEqual(toRouteTable(createRouter(store)))
  })
})

describe("sidecar", () => {
  let data = ""
  beforeAll(async () => {
    data = await mkdtemp(join(tmpdir(), "sidecar-"))
  })
  afterAll(() => rm(data, { recursive: true, force: true, maxRetries: 10 }))

  test("reports its port, answers with the token, and stops when stdin closes", async () => {
    const entry = join(import.meta.dir, "../src/sidecar.ts")
    const child = Bun.spawn([process.execPath, entry, data], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "inherit",
    })
    child.stdin.write(`${token}\n`)
    await child.stdin.flush()
    const output = child.stdout.pipeThrough(new TextDecoderStream()).getReader()
    const { port } = JSON.parse((await output.read()).value ?? "") as { port: number }
    const url = `http://127.0.0.1:${port}/notes`
    expect((await fetch(url)).status).toBe(401)
    expect((await fetch(url, { headers: { authorization: `Bearer ${token}` } })).status).toBe(200)
    await child.stdin.end()
    expect(await child.exited).toBe(0)
  })
})
