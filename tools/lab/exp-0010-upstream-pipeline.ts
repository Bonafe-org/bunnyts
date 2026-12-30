#!/usr/bin/env bun
/**
 * EXP-0010: requests per second under default security, against upstream before and after its
 * compiled request pipeline.
 */

import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runHttpLoad } from "../http-load.ts"
import { type Variant, runExperiment } from "./experiment.ts"
import { ROOT, save } from "./save.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 20)
const TRIAL_MS = Number(process.env.LAB_TRIAL_MS ?? 400)
const CONNECTIONS = Number(process.env.LAB_CONNECTIONS ?? 64)
const SEED = Number(process.env.LAB_SEED ?? 20261230)

/** Checkouts of upstream at the commit before `07884b0` and at `4542b56`. */
const BEFORE = process.env.LAB_UPSTREAM_BEFORE
const AFTER = process.env.LAB_UPSTREAM_AFTER
if (BEFORE === undefined || AFTER === undefined) {
  throw new Error("set LAB_UPSTREAM_BEFORE and LAB_UPSTREAM_AFTER to two upstream checkouts")
}

interface Framework {
  readonly description: string
  readonly entry: string
  readonly className: string
}

const FRAMEWORKS: Readonly<Record<string, Framework>> = {
  bunny: {
    description: "BunnyTS on this branch",
    entry: join(ROOT, "packages/core/src/index.ts"),
    className: "Bunny",
  },
  "upstream-before": {
    description: "Upstream at the parent of 07884b0, before the compiled pipeline",
    entry: join(BEFORE, "packages/core/src/index.ts"),
    className: "Hyper",
  },
  "upstream-after": {
    description: "Upstream at 4542b56, with the compiled pipeline and its fast paths",
    entry: join(AFTER, "packages/core/src/index.ts"),
    className: "Hyper",
  },
}

interface Workload {
  readonly id: string
  readonly title: string
  readonly request: (port: number) => string
  readonly expected: string
}

const POST_BODY = `{"name":"Ada","tags":["a","b"]}`

const WORKLOADS: readonly Workload[] = [
  {
    id: "EXP-0010-json",
    title: "GET /json, a handler that takes no input",
    request: (port) => `GET /json HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`,
    expected: `{"message":"Hello, World!"}`,
  },
  {
    id: "EXP-0010-params",
    title: "GET /users/:id with a query string, a handler that reads both",
    request: (port) => `GET /users/42?page=3 HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`,
    expected: `{"id":"42","page":"3"}`,
  },
  {
    id: "EXP-0010-post",
    title: "POST /echo with a JSON body",
    request: (port) =>
      `POST /echo HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Type: application/json\r\n` +
      `Content-Length: ${POST_BODY.length}\r\n\r\n${POST_BODY}`,
    expected: `{"name":"Ada"}`,
  },
]

function appCode({ entry, className }: Framework): string {
  return `import { ${className} } from ${JSON.stringify(entry)}
const a = new ${className}()
  .get("/json", () => ({ message: "Hello, World!" }))
  .get("/users/:id", ({ params, query }) => ({ id: params.id, page: query.page }))
  .post("/echo", ({ body }) => ({ name: body.name }))
a.listen({ port: 0, hostname: "127.0.0.1", banner: false })
console.log(a.server?.port)`
}

const work = await mkdtemp(join(tmpdir(), "bunny-exp-0010-"))
const servers: Bun.Subprocess[] = []

async function serve(id: string, framework: Framework): Promise<number> {
  const file = join(work, `${id}.ts`)
  await Bun.write(file, appCode(framework))
  const child = Bun.spawn([process.execPath, file], {
    cwd: work,
    env: { ...process.env, NODE_ENV: "production" },
    stdout: "pipe",
    stderr: "inherit",
  })
  servers.push(child)
  const { value } = await child.stdout.getReader().read()
  return Number(new TextDecoder().decode(value))
}

/** Sends the workload's request once and fails unless the answer is the expected one. */
async function check(id: string, port: number, workload: Workload): Promise<void> {
  const [head = "", payload = ""] = workload.request(port).split("\r\n\r\n")
  const [requestLine = "", ...headerLines] = head.split("\r\n")
  const [method = "GET", path = "/"] = requestLine.split(" ")
  const headers = Object.fromEntries(
    headerLines
      .map((line) => line.split(": ") as [string, string])
      .filter(([name]) => name !== "Host"),
  )
  const answer = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers,
    body: payload === "" ? undefined : payload,
  })
  const text = await answer.text()
  if (answer.status !== 200 || text !== workload.expected) {
    throw new Error(`${id} answered ${workload.id} with ${answer.status} ${text}`)
  }
}

try {
  const ports = new Map<string, number>()
  for (const [id, framework] of Object.entries(FRAMEWORKS))
    ports.set(id, await serve(id, framework))

  for (const workload of WORKLOADS) {
    const variants: Variant[] = []
    for (const [id, { description }] of Object.entries(FRAMEWORKS)) {
      const port = ports.get(id) ?? 0
      await check(id, port, workload)
      const request = workload.request(port)
      variants.push({
        id,
        description,
        trial: async () => (await runHttpLoad(port, request, TRIAL_MS, CONNECTIONS, 1)).rps,
      })
    }
    await save(
      await runExperiment({
        id: workload.id,
        title: `Requests per second for ${workload.title}`,
        hypothesis:
          "Under default security, upstream's compiled pipeline serves more requests per second " +
          "than upstream before it, by more than the noise of this machine, and more than BunnyTS.",
        unit: "requests/s",
        baseline: "bunny",
        variants,
        blocks: BLOCKS,
        warmupTrials: 3,
        seed: SEED,
        parameters: { trialMs: TRIAL_MS, connections: CONNECTIONS, pipeline: 1 },
      }),
    )
  }
} finally {
  for (const server of servers) server.kill()
  await Promise.all(servers.map((server) => server.exited))
  await rm(work, { recursive: true, force: true, maxRetries: 10 })
}
