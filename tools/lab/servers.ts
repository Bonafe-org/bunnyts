/** The same small API written for BunnyTS, `Bun.serve()`, Hono, Elysia, and Fastify, each in its own process. */

import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type LoadResult, runHttpLoad } from "../http-load.ts"
import { ROOT } from "./save.ts"

export const VERSIONS = { hono: "5.0.7", elysia: "1.4.34", fastify: "5.12.10" }

const TOKEN = "Bearer lab-token"
const NOTE = JSON.stringify({ id: 42, title: "Hello", tags: ["bun", "http", "lab"] })

export interface Workload {
  readonly id: string
  readonly description: string
  readonly method: "GET" | "POST"
  readonly path: string
  readonly headers?: Readonly<Record<string, string>>
  readonly body?: string
  readonly status: number
  /** The exact JSON answer, or the fields an error answer must contain. */
  readonly answer: unknown
}

const ITEMS = Array.from({ length: 200 }, (_, i) => ({ id: i + 1, name: `item-${i + 1}` }))

export const WORKLOADS: readonly Workload[] = [
  {
    id: "json",
    description: "GET that returns a small object",
    method: "GET",
    path: "/json",
    status: 200,
    answer: { message: "Hello, World!" },
  },
  {
    id: "params",
    description: "GET with two path parameters, among 100 other routes",
    method: "GET",
    path: "/users/42/posts/99",
    status: 200,
    answer: { id: "42", postId: "99" },
  },
  {
    id: "middleware",
    description: "GET behind three middleware that do nothing",
    method: "GET",
    path: "/mw",
    status: 200,
    answer: { ok: true },
  },
  {
    id: "auth",
    description: "GET behind a check of the Authorization header",
    method: "GET",
    path: "/private",
    headers: { authorization: TOKEN },
    status: 200,
    answer: { ok: true },
  },
  {
    id: "validate",
    description: "POST of a JSON body checked by the same function everywhere",
    method: "POST",
    path: "/notes",
    headers: { "content-type": "application/json" },
    body: NOTE,
    status: 200,
    answer: { ok: true, note: JSON.parse(NOTE) },
  },
  {
    id: "error",
    description: "GET whose handler throws the framework's own 409",
    method: "GET",
    path: "/conflict",
    status: 409,
    answer: undefined,
  },
  {
    id: "items",
    description: "GET that returns 200 objects",
    method: "GET",
    path: "/items",
    status: 200,
    answer: ITEMS,
  },
]

/** One HTTP/1.1 request as it goes on the wire. */
export function rawRequest(workload: Pick<Workload, "method" | "path" | "headers" | "body">) {
  const headers = Object.entries(workload.headers ?? {}).map(([name, value]) => `${name}: ${value}`)
  if (workload.body !== undefined) {
    headers.push(`content-length: ${Buffer.byteLength(workload.body)}`)
  }
  const head = [`${workload.method} ${workload.path} HTTP/1.1`, "Host: 127.0.0.1", ...headers]
  return `${head.join("\r\n")}\r\n\r\n${workload.body ?? ""}`
}

const SHARED = `
const ITEMS = Array.from({ length: 200 }, (_, i) => ({ id: i + 1, name: "item-" + (i + 1) }))
const FILLER = Array.from({ length: 100 }, (_, i) => "/filler" + i)
const text = (size) => "x".repeat(Number(size))
const allowed = (value) => value === ${JSON.stringify(TOKEN)}
function isNote(value) {
  return typeof value === "object" && value !== null && typeof value.id === "number" &&
    typeof value.title === "string" && Array.isArray(value.tags)
}
// The lab asks over IPC, so no framework has an extra route for it.
process.on("message", () => {
  const { user, system } = process.cpuUsage()
  process.send({ cpuUs: user + system, rssBytes: process.memoryUsage().rss })
})
const ready = (port) => {
  if (process.send) process.send({ port })
  else console.log("READY")
}
`

const core = JSON.stringify(join(ROOT, "packages/core/src/index.ts"))

const bunny = (options: string) => `
import { Bunny, MINIMAL_SECURITY, createError, route } from ${core}
${SHARED}
const pass = ({ next }) => next()
const auth = ({ req, next }) => {
  if (!allowed(req.headers.get("authorization"))) throw createError({ status: 401, message: "no" })
  return next()
}
const note = { "~standard": { version: 1, vendor: "lab", validate: (value) =>
  isNote(value) ? { value } : { issues: [{ message: "invalid" }] } } }
let a = new Bunny(${options})
for (const path of FILLER) a = a.get(path, () => ({ ok: true }))
a = a
  .get("/json", () => ({ message: "Hello, World!" }))
  .get("/users/:id/posts/:postId", ({ params }) => ({ id: params.id, postId: params.postId }))
  .get("/items", () => ITEMS)
  .get("/text/:size", ({ params }) => text(params.size))
  .get("/conflict", () => { throw createError({ status: 409, code: "conflict", message: "taken" }) })
  .use([
    route.get("/mw").use(pass).use(pass).use(pass).handle(() => ({ ok: true })),
    route.get("/private").use(auth).handle(() => ({ ok: true })),
    route.post("/notes").body(note).handle(({ body }) => ({ ok: true, note: body })),
  ])
a.listen({ port: 0, hostname: "127.0.0.1", banner: false })
ready(a.server.port)
`

export interface ServerSource {
  readonly id: string
  readonly description: string
  readonly code: string
}

export const SERVERS: readonly ServerSource[] = [
  {
    id: "bunny-minimal",
    description: "BunnyTS with MINIMAL_SECURITY, which matches what the others do by default",
    code: bunny("{ security: MINIMAL_SECURITY }"),
  },
  {
    id: "bunny-default",
    description: "BunnyTS with its default security",
    code: bunny(""),
  },
  {
    id: "bun-serve",
    description: "Bun.serve() with a routes object and the same checks written by hand",
    code: `${SHARED}
const s = Bun.serve({ port: 0, hostname: "127.0.0.1", routes: {
  ...Object.fromEntries(FILLER.map((path) => [path, () => Response.json({ ok: true })])),
  "/json": () => Response.json({ message: "Hello, World!" }),
  "/users/:id/posts/:postId": (req) => Response.json({ id: req.params.id, postId: req.params.postId }),
  "/items": () => Response.json(ITEMS),
  "/text/:size": (req) => new Response(text(req.params.size)),
  "/conflict": () => Response.json({ code: "conflict", message: "taken" }, { status: 409 }),
  "/mw": () => Response.json({ ok: true }),
  "/private": (req) => allowed(req.headers.get("authorization"))
    ? Response.json({ ok: true }) : Response.json({ message: "no" }, { status: 401 }),
  "/notes": { POST: async (req) => {
    const note = await req.json()
    return isNote(note) ? Response.json({ ok: true, note }) : Response.json({ message: "invalid" }, { status: 400 })
  } },
} })
ready(s.port)
`,
  },
  {
    id: "hono",
    description: `Hono ${VERSIONS.hono} on Bun`,
    code: `import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
${SHARED}
const pass = (_c, next) => next()
const a = new Hono()
for (const path of FILLER) a.get(path, (c) => c.json({ ok: true }))
a.get("/json", (c) => c.json({ message: "Hello, World!" }))
a.get("/users/:id/posts/:postId", (c) => c.json({ id: c.req.param("id"), postId: c.req.param("postId") }))
a.get("/items", (c) => c.json(ITEMS))
a.get("/text/:size", (c) => c.text(text(c.req.param("size"))))
a.get("/conflict", () => { throw new HTTPException(409, { message: "taken" }) })
a.get("/mw", pass, pass, pass, (c) => c.json({ ok: true }))
a.get("/private", (c, next) => {
  if (!allowed(c.req.header("authorization"))) throw new HTTPException(401)
  return next()
}, (c) => c.json({ ok: true }))
a.post("/notes", async (c) => {
  const note = await c.req.json()
  if (!isNote(note)) throw new HTTPException(400)
  return c.json({ ok: true, note })
})
ready(Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: a.fetch }).port)
`,
  },
  {
    id: "elysia",
    description: `Elysia ${VERSIONS.elysia} on Bun`,
    code: `import { Elysia } from "elysia"
${SHARED}
const pass = () => {}
const a = new Elysia()
for (const path of FILLER) a.get(path, () => ({ ok: true }))
a.get("/json", () => ({ message: "Hello, World!" }))
a.get("/users/:id/posts/:postId", ({ params }) => ({ id: params.id, postId: params.postId }))
a.get("/items", () => ITEMS)
a.get("/text/:size", ({ params }) => text(params.size))
a.get("/conflict", ({ status }) => { throw status(409, { code: "conflict", message: "taken" }) })
a.get("/mw", () => ({ ok: true }), { beforeHandle: [pass, pass, pass] })
a.get("/private", () => ({ ok: true }), {
  beforeHandle: ({ headers, status }) => { if (!allowed(headers.authorization)) return status(401) },
})
a.post("/notes", ({ body, status }) => isNote(body) ? { ok: true, note: body } : status(400))
a.listen({ port: 0, hostname: "127.0.0.1" })
ready(a.server.port)
`,
  },
  {
    id: "fastify",
    description: `Fastify ${VERSIONS.fastify} on Bun, not on Node.js, where it is usually run`,
    code: `import Fastify from "fastify"
${SHARED}
const pass = (_req, _reply, done) => done()
const fail = (status) => Object.assign(new Error("taken"), { statusCode: status })
const a = Fastify()
for (const path of FILLER) a.get(path, async () => ({ ok: true }))
a.get("/json", async () => ({ message: "Hello, World!" }))
a.get("/users/:id/posts/:postId", async (req) => ({ id: req.params.id, postId: req.params.postId }))
a.get("/items", async () => ITEMS)
a.get("/text/:size", async (req) => text(req.params.size))
a.get("/conflict", async () => { throw fail(409) })
a.get("/mw", { preHandler: [pass, pass, pass] }, async () => ({ ok: true }))
a.get("/private", { preHandler: (req, _reply, done) =>
  done(allowed(req.headers.authorization) ? undefined : fail(401)) }, async () => ({ ok: true }))
a.post("/notes", async (req) => {
  if (!isNote(req.body)) throw fail(400)
  return { ok: true, note: req.body }
})
await a.listen({ port: 0, host: "127.0.0.1" })
ready(a.server.address().port)
`,
  },
]

export interface Usage {
  /** User and system CPU time since the process started. */
  readonly cpuUs: number
  readonly rssBytes: number
}

export interface RunningServer {
  readonly id: string
  readonly description: string
  readonly port: number
  readonly usage: () => Promise<Usage>
}

/** Writes the sources to a temporary folder with their dependencies, and removes it at the end. */
export async function withSources<T>(
  ids: readonly string[],
  run: (files: ReadonlyMap<string, string>, folder: string) => Promise<T>,
): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "bunny-lab-"))
  try {
    await Bun.write(join(folder, "package.json"), JSON.stringify({ dependencies: VERSIONS }))
    const install = Bun.spawnSync([process.execPath, "install"], { cwd: folder })
    if (install.exitCode !== 0) throw new Error(install.stderr.toString())
    const files = new Map<string, string>()
    for (const id of ids) {
      const source = SERVERS.find((server) => server.id === id)
      if (!source) throw new Error(`no server called "${id}"`)
      const file = join(folder, `${id}.js`)
      await Bun.write(file, source.code)
      files.set(id, file)
    }
    return await run(files, folder)
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 10 })
  }
}

/** Throws unless the server gives exactly the expected answer, so every trial compares equal work. */
async function checkAnswers(id: string, port: number): Promise<void> {
  for (const workload of WORKLOADS) {
    const response = await fetch(`http://127.0.0.1:${port}${workload.path}`, {
      method: workload.method,
      headers: { ...workload.headers },
      ...(workload.body === undefined ? {} : { body: workload.body }),
    })
    const text = await response.text()
    const matches =
      response.status === workload.status &&
      (workload.answer === undefined || Bun.deepEquals(JSON.parse(text), workload.answer))
    if (!matches) throw new Error(`${id} ${workload.id}: ${response.status} ${text.slice(0, 200)}`)
  }
  const refused = await fetch(`http://127.0.0.1:${port}/private`)
  const invalid = await fetch(`http://127.0.0.1:${port}/notes`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  })
  if (refused.status !== 401 || invalid.status < 400) {
    throw new Error(`${id}: the checks let a bad request through`)
  }
}

/** Starts the servers, checks what they answer, and stops them when `run` ends. */
export async function withServers<T>(
  ids: readonly string[],
  run: (servers: readonly RunningServer[]) => Promise<T>,
): Promise<T> {
  return withSources(ids, async (files, folder) => {
    const children: Bun.Subprocess[] = []
    try {
      const running: RunningServer[] = []
      for (const [id, file] of files) {
        const waiting: ((message: never) => void)[] = []
        const next = () => new Promise<never>((resolve) => waiting.push(resolve))
        const started: Promise<{ port: number }> = next()
        const child = Bun.spawn([process.execPath, file], {
          cwd: folder,
          env: { ...process.env, NODE_ENV: "production" },
          stdout: "ignore",
          stderr: "inherit",
          ipc: (message) => waiting.shift()?.(message as never),
        })
        children.push(child)
        const exited = child.exited.then((code) => {
          throw new Error(`${id} ended with ${code}`)
        })
        exited.catch(() => {})
        const { port } = await Promise.race([started, exited])
        await checkAnswers(id, port)
        running.push({
          id,
          description: SERVERS.find((server) => server.id === id)?.description ?? id,
          port,
          usage: () => {
            const answer = next()
            child.send("usage")
            return Promise.race([answer as Promise<Usage>, exited])
          },
        })
      }
      return await run(running)
    } finally {
      for (const child of children) child.kill()
      await Promise.all(children.map((child) => child.exited))
    }
  })
}

/** Applies load for `durationMs` and returns what the client saw and what the server spent. */
export async function loadTrial(
  server: RunningServer,
  requests: readonly string[],
  durationMs: number,
  connections: number,
): Promise<LoadResult & { readonly cpuUsPerRequest: number }> {
  const before = await server.usage()
  const result = await runHttpLoad(server.port, requests, durationMs, connections, 1)
  const after = await server.usage()
  if (result.count === 0 || result.serverErrors > 0 || result.brokenConnections > 0) {
    throw new Error(
      `${server.id}: ${result.count} answers, ${result.serverErrors} server errors, ` +
        `${result.brokenConnections} broken connections`,
    )
  }
  return { ...result, cpuUsPerRequest: (after.cpuUs - before.cpuUs) / result.count }
}
