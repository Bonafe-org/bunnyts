#!/usr/bin/env bun
/** EXP-0003: requests per second for `GET /json` over HTTP, against Hono, Elysia, and Bun.serve. */

import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runHttpLoad } from "../http-load.ts"
import { type Variant, runExperiment } from "./experiment.ts"
import { ROOT, save } from "./save.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 20)
const TRIAL_MS = Number(process.env.LAB_TRIAL_MS ?? 400)
const CONNECTIONS = Number(process.env.LAB_CONNECTIONS ?? 64)
const SEED = Number(process.env.LAB_SEED ?? 20261227)
const VERSIONS = { hono: "5.0.6", elysia: "1.4.34" }

const core = JSON.stringify(join(ROOT, "packages/core/src/index.ts"))
const body = `{ message: "Hello, World!" }`
const listen = `{ port: 0, hostname: "127.0.0.1" }`

/** Each app starts the way its own documentation shows. */
const APPS: Readonly<Record<string, { readonly description: string; readonly code: string }>> = {
  "bun-serve": {
    description: "Bun.serve() with a routes object",
    code: `const s = Bun.serve({ ...${listen}, routes: { "/json": () => Response.json(${body}) } })
console.log(s.port)`,
  },
  "bunny-default": {
    description: "BunnyTS with its default security",
    code: `import { Bunny } from ${core}
const a = new Bunny().get("/json", () => (${body}))
a.listen({ ...${listen}, banner: false })
console.log(a.server?.port)`,
  },
  "bunny-minimal": {
    description: "BunnyTS with MINIMAL_SECURITY, which matches what the others do by default",
    code: `import { Bunny, MINIMAL_SECURITY } from ${core}
const a = new Bunny({ security: MINIMAL_SECURITY }).get("/json", () => (${body}))
a.listen({ ...${listen}, banner: false })
console.log(a.server?.port)`,
  },
  hono: {
    description: `Hono ${VERSIONS.hono}`,
    code: `import { Hono } from "hono"
const a = new Hono().get("/json", (c) => c.json(${body}))
console.log(Bun.serve({ ...${listen}, fetch: a.fetch }).port)`,
  },
  elysia: {
    description: `Elysia ${VERSIONS.elysia}`,
    code: `import { Elysia } from "elysia"
const a = new Elysia().get("/json", () => (${body})).listen(${listen})
console.log(a.server?.port)`,
  },
}

const work = await mkdtemp(join(tmpdir(), "bunny-exp-0003-"))
const servers: Bun.Subprocess[] = []

async function serve(id: string, code: string): Promise<number> {
  const file = join(work, `${id}.ts`)
  await Bun.write(file, code)
  const child = Bun.spawn([process.execPath, file], {
    cwd: work,
    env: { ...process.env, NODE_ENV: "production" },
    stdout: "pipe",
    stderr: "inherit",
  })
  servers.push(child)
  const { value } = await child.stdout.getReader().read()
  const port = Number(new TextDecoder().decode(value))
  const answer = await fetch(`http://127.0.0.1:${port}/json`)
  if (JSON.stringify(await answer.json()) !== `{"message":"Hello, World!"}`) {
    throw new Error(`${id} gave another answer`)
  }
  return port
}

try {
  await Bun.write(join(work, "package.json"), JSON.stringify({ dependencies: VERSIONS }))
  const install = Bun.spawnSync([process.execPath, "install"], { cwd: work })
  if (install.exitCode !== 0) throw new Error(install.stderr.toString())

  const variants: Variant[] = []
  for (const [id, { description, code }] of Object.entries(APPS)) {
    const port = await serve(id, code)
    const request = `GET /json HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`
    variants.push({
      id,
      description,
      trial: async () => (await runHttpLoad(port, request, TRIAL_MS, CONNECTIONS, 1)).rps,
    })
  }
  await save(
    await runExperiment({
      id: "EXP-0003",
      title: "Requests per second for GET /json over HTTP",
      hypothesis:
        "BunnyTS with MINIMAL_SECURITY is within 5% of Bun.serve() and not slower than Hono or " +
        "Elysia. The default security settings cost it part of that.",
      unit: "requests/s",
      baseline: "bunny-minimal",
      variants,
      blocks: BLOCKS,
      warmupTrials: 3,
      seed: SEED,
      parameters: { trialMs: TRIAL_MS, connections: CONNECTIONS, pipeline: 1, ...VERSIONS },
    }),
  )
} finally {
  for (const server of servers) server.kill()
  await Promise.all(servers.map((server) => server.exited))
  await rm(work, { recursive: true, force: true, maxRetries: 10 })
}
