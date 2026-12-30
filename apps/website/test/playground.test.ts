// The playground: its templates against the real packages, the sandbox's policy, the shims that
// stand in for Bun in the browser, share links, and the bundled worker.
import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { unzipSync } from "fflate"
import { GET as sandboxRoute } from "../app/sandbox/route"
import { MAX_LOGS, type RunResult } from "../lib/playground/protocol"
import { SANDBOX_HOST_HTML } from "../lib/playground/sandbox-host"
import {
  decodeProjectHash,
  encodeProjectHash,
  localRunSteps,
  MAX_PROJECT_CHARS,
  parseProject,
  zipProject,
} from "../lib/playground/share"
import { PLAYGROUND_TEMPLATES } from "../lib/playground/templates"
import { PLAYGROUND_MODULES } from "../playground/modules"
import { createRunner } from "../playground/run"
import { AsyncLocalStorage } from "../playground/shims/async-hooks"
import { CookieMap, xxHash3 } from "../playground/shims/bun"
import { TEMPLATES } from "../../../packages/cli/src/templates"
import { buildPlaygroundRuntime } from "../../../tools/build-playground-runtime"

const GET = { method: "GET", headers: {} } as const

function project(source: string, extra: Record<string, string> = {}) {
  return { entry: "src/app.ts", files: { "src/app.ts": source, ...extra } }
}

async function runOne(source: string, path = "/", extra?: Record<string, string>) {
  const result = await createRunner(PLAYGROUND_MODULES)(
    project(source, extra),
    [{ ...GET, path }],
    true,
  )
  return result.outcomes[0]!
}

describe("templates", () => {
  for (const template of PLAYGROUND_TEMPLATES) {
    test(`${template.id}: every sample request answers as the template says`, async () => {
      const result = await createRunner(PLAYGROUND_MODULES)(template, template.samples, true)
      expect(result.outcomes).toHaveLength(template.samples.length)
      result.outcomes.forEach((outcome, index) => {
        const sample = template.samples[index]!
        if (!outcome.ok) throw new Error(`${sample.label}: ${outcome.error.message}`)
        expect(`${sample.label} ${outcome.response.status}`).toBe(
          `${sample.label} ${sample.expectStatus}`,
        )
      })
      expect(result.routes.length).toBeGreaterThan(0)
    })
  }

  test("ids are unique and every guide link is a docs path", () => {
    const ids = PLAYGROUND_TEMPLATES.map((template) => template.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const template of PLAYGROUND_TEMPLATES) {
      expect(template.docs.startsWith("/docs/")).toBe(true)
      expect(Object.hasOwn(template.files, template.entry)).toBe(true)
    }
  })

  test("the minimal template is the file `bunny init` writes", () => {
    const minimal = PLAYGROUND_TEMPLATES.find((template) => template.id === "minimal")!
    expect(minimal.files["src/app.ts"]).toBe(TEMPLATES.minimal!.files["src/app.ts"]!)
  })
})

describe("running a project", () => {
  test("state lasts between runs until the source changes or a fresh run is asked for", async () => {
    const run = createRunner(PLAYGROUND_MODULES)
    const counter = project(
      `import { Bunny, ok } from "@bunnyts/core"\nlet hits = 0\nexport default new Bunny().get("/", () => ok({ hits: ++hits }))`,
    )
    const body = (result: RunResult) => {
      const outcome = result.outcomes[0]!
      return outcome.ok ? outcome.response.body : outcome.error.message
    }
    expect(body(await run(counter, [{ ...GET, path: "/" }], false))).toBe('{"hits":1}')
    expect(body(await run(counter, [{ ...GET, path: "/" }], false))).toBe('{"hits":2}')
    expect(body(await run(counter, [{ ...GET, path: "/" }], true))).toBe('{"hits":1}')
  })

  test("a syntax error names the file and line", async () => {
    const outcome = await runOne(`import { Bunny } from "@bunnyts/core"\nexport default new Bunny(`)
    expect(outcome).toMatchObject({
      ok: false,
      error: { phase: "compile", file: "src/app.ts", line: 2 },
    })
  })

  test("an import outside the allowlist says what can be imported", async () => {
    const outcome = await runOne(
      `import { readFileSync } from "node:fs"\nexport default readFileSync`,
    )
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.error.phase).toBe("load")
    expect(outcome.error.message).toContain('"node:fs" is not available in the playground')
    expect(outcome.error.message).toContain("@bunnyts/core")
  })

  test("a missing file and a missing app export are explained", async () => {
    const missing = await runOne(`import { x } from "./nope"\nexport default x`)
    expect(missing).toMatchObject({ ok: false, error: { phase: "load", file: "src/app.ts" } })

    const noApp = await runOne(`export const answer = 42`)
    expect(noApp.ok).toBe(false)
    if (!noApp.ok) expect(noApp.error.message).toContain("does not export an app")
  })

  test("an error thrown while loading is reported, not thrown at the caller", async () => {
    const outcome = await runOne(`throw new TypeError("boom at load")`)
    expect(outcome).toMatchObject({
      ok: false,
      error: { phase: "load", message: "TypeError: boom at load", file: "src/app.ts" },
    })
  })

  test("only BunnyError messages reach the response, as in a real app", async () => {
    // Core reports the error on the console; in the worker that lands in the Console tab.
    const reported = spyOn(console, "error").mockImplementation(() => {})
    const outcome = await runOne(
      `import { Bunny } from "@bunnyts/core"\nexport default new Bunny().get("/", () => { throw new Error("secret detail") })`,
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.response.status).toBe(500)
    expect(outcome.response.body).not.toContain("secret detail")
    expect(reported.mock.calls.flat().map(String).join(" ")).toContain("secret detail")
    reported.mockRestore()
  })

  test("console output is captured per request and bounded", async () => {
    const outcome = await runOne(
      `import { Bunny, ok } from "@bunnyts/core"
export default new Bunny().get("/", () => {
  for (let i = 0; i < ${MAX_LOGS + 50}; i++) console.log("line", i, { nested: true })
  console.error(new RangeError("kept out"))
  return ok({ done: true })
})`,
    )
    expect(outcome.logs).toHaveLength(MAX_LOGS + 1)
    expect(outcome.logs[0]).toEqual({ level: "log", text: 'line 0 {\n  "nested": true\n}' })
    expect(outcome.logs.at(-1)?.text).toContain("Output stopped")
  })

  test("relative imports resolve across folders, with or without an extension", async () => {
    const outcome = await runOne(
      `import { Bunny, ok } from "@bunnyts/core"\nimport { double } from "./lib/math.ts"\nimport { name } from "./lib"\nexport default new Bunny().get("/", () => ok({ value: double(21), name }))`,
      "/",
      {
        "src/lib/math.ts": `export const double = (n: number): number => n * 2`,
        "src/lib/index.ts": `export { name } from "../name"`,
        "src/name.ts": `export const name: string = "bunny"`,
      },
    )
    expect(outcome.ok && outcome.response.body).toBe('{"value":42,"name":"bunny"}')
  })
})

describe("sandbox frame", () => {
  test("is served under a policy that isolates it however it is opened", async () => {
    const response = await sandboxRoute()
    const policy = response.headers.get("content-security-policy") ?? ""
    const directives = policy.split("; ")

    // An opaque origin even when the URL is opened directly, outside the page's iframe.
    expect(directives).toContain("sandbox allow-scripts")
    expect(policy).not.toContain("allow-same-origin")
    // No network for the frame or the worker it starts.
    expect(directives).toContain("default-src 'none'")
    expect(policy).not.toContain("connect-src")
    expect(directives).toContain("frame-ancestors 'self'")
    // The inline script is allowed by hash; arbitrary inline script is not.
    expect(policy).not.toContain("'unsafe-inline'")

    const script = /<script>([\s\S]*)<\/script>/.exec(await response.text())![1]!
    const digest = new Bun.CryptoHasher("sha256").update(script).digest("base64")
    expect(policy).toContain(`'sha256-${digest}'`)
  })

  test("the host script refuses to run with a real origin, and only listens to its parent", () => {
    const script = /<script>([\s\S]*)<\/script>/.exec(SANDBOX_HOST_HTML)![1]!
    const guard = script.indexOf('if (self.origin !== "null" || window.parent === window) return')
    expect(guard).toBeGreaterThan(-1)
    // Nothing that acts comes before the guard.
    expect(guard).toBeLessThan(script.indexOf("addEventListener"))
    expect(guard).toBeLessThan(script.indexOf("new Worker"))
    expect(script).toContain("if (event.source !== window.parent) return")
  })
})

describe("shims", () => {
  test("CookieMap reads and writes cookies the way Bun.CookieMap does", () => {
    // A repeated name reads as its first value in both; Bun also lists the repeat when
    // iterating, which the stand-in does not.
    expect(new CookieMap("a=1; a=2").get("a")).toBe(new Bun.CookieMap("a=1; a=2").get("a"))

    const header = "theme=dark; session=abc%20def; empty="
    const ours = new CookieMap(header)
    const buns = new Bun.CookieMap(header)
    for (const name of ["theme", "session", "empty", "absent"]) {
      expect(ours.get(name)).toBe(buns.get(name))
      expect(ours.has(name)).toBe(buns.has(name))
    }
    expect(ours.size).toBe(buns.size)

    for (const map of [ours, buns]) {
      map.set("seen", "a b;c")
      map.set("token", "t", {
        httpOnly: true,
        secure: true,
        sameSite: "strict",
        maxAge: 60,
        path: "/api",
      })
      map.set({ name: "wide", value: "1", domain: "example.com" })
      map.delete("theme")
    }
    expect(ours.toSetCookieHeaders().sort()).toEqual(buns.toSetCookieHeaders().sort())
    expect(ours.get("theme")).toBe(buns.get("theme"))
    expect(ours.toJSON()).toEqual(buns.toJSON())
  })

  test("the hash is stable, 64-bit, and spreads different inputs", () => {
    expect(xxHash3("hello")).toBe(xxHash3(new TextEncoder().encode("hello")))
    expect(xxHash3("hello")).not.toBe(xxHash3("hellp"))
    expect(xxHash3("")).toBe(0xcbf29ce484222325n)
    expect(xxHash3("a".repeat(1000))).toBeLessThan(2n ** 64n)
  })

  test("AsyncLocalStorage keeps the store until an async callback settles", async () => {
    const storage = new AsyncLocalStorage<string>()
    expect(storage.getStore()).toBeUndefined()
    expect(storage.run("sync", () => storage.getStore())).toBe("sync")
    expect(storage.getStore()).toBeUndefined()

    const seen = await storage.run("async", async () => {
      await Promise.resolve()
      return storage.getStore()
    })
    expect(seen).toBe("async")
    await Promise.resolve()
    expect(storage.getStore()).toBeUndefined()
    expect(() =>
      storage.run("throws", () => {
        throw new Error("x")
      }),
    ).toThrow("x")
    expect(storage.getStore()).toBeUndefined()
  })
})

describe("share links and downloads", () => {
  const todo = PLAYGROUND_TEMPLATES.find((template) => template.id === "todo")!

  test("a project survives the round trip through the address", () => {
    const hash = encodeProjectHash(todo)
    expect(hash).toMatch(/^#code=[A-Za-z0-9_-]+$/)
    expect(decodeProjectHash(hash)).toEqual({ project: { files: todo.files, entry: todo.entry } })

    const request = {
      method: "POST",
      path: "/todos",
      headers: { "content-type": "application/json" },
      body: "{}",
    }
    expect(decodeProjectHash(encodeProjectHash(todo, request))?.request).toEqual(request)
    // A request that is not plain bounded strings is dropped; the project still opens.
    for (const bad of [
      { ...request, method: "get it" },
      { ...request, headers: { a: 1 } },
      { ...request, body: 5 },
    ]) {
      const shared = decodeProjectHash(encodeProjectHash(todo, bad as never))
      expect(shared?.project.entry).toBe(todo.entry)
      expect(shared?.request).toBeUndefined()
    }
  })

  test("anything that is not a bounded project with safe paths is refused", () => {
    expect(decodeProjectHash("")).toBeUndefined()
    expect(decodeProjectHash("#code=not-deflate")).toBeUndefined()
    expect(decodeProjectHash("#other=abc")).toBeUndefined()

    const valid = { entry: "src/app.ts", files: { "src/app.ts": "export {}" } }
    expect(parseProject(valid)).toEqual(valid)
    for (const path of [
      "../etc/passwd.ts",
      "/abs.ts",
      "src/../x.ts",
      "src/app.js",
      "src//x.ts",
      "__proto__",
    ]) {
      expect(
        parseProject({ entry: "src/app.ts", files: { ...valid.files, [path]: "" } }),
      ).toBeUndefined()
    }
    expect(parseProject({ entry: "src/missing.ts", files: valid.files })).toBeUndefined()
    expect(parseProject({ entry: "src/app.ts", files: { "src/app.ts": 42 } })).toBeUndefined()
    expect(parseProject({ entry: "src/app.ts", files: {} })).toBeUndefined()
    expect(
      parseProject({
        entry: "src/app.ts",
        files: { "src/app.ts": "x".repeat(MAX_PROJECT_CHARS + 1) },
      }),
    ).toBeUndefined()
    const many = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`src/f${i}.ts`, ""]))
    expect(parseProject({ entry: "src/f0.ts", files: many })).toBeUndefined()
  })

  test("the download holds the sources and the commands to run them", () => {
    const files = unzipSync(zipProject(todo))
    expect(Object.keys(files).sort()).toEqual(
      ["README.md", ...Object.keys(todo.files)].map((path) => `bunny-playground/${path}`).sort(),
    )
    const readme = new TextDecoder().decode(files["bunny-playground/README.md"])
    expect(localRunSteps(todo)).toEqual([
      "bun create bunnyts my-api",
      "cd my-api",
      "bun add valibot",
      "cp -r ../bunny-playground/src/. src/",
      "bun run dev",
    ])
    for (const step of localRunSteps(todo)) expect(readme).toContain(step)

    const openapi = PLAYGROUND_TEMPLATES.find((template) => template.id === "openapi")!
    expect(localRunSteps(openapi)).toContain("bunx bunny add openapi openapi-valibot")
  })
})

describe("bundled worker", () => {
  let dir: string
  let bundle: string

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "bunny-playground-"))
    bundle = join(dir, "runtime.js")
    await buildPlaygroundRuntime(bundle)
  })
  afterAll(() => rm(dir, { recursive: true, force: true }))

  test("has no Node built-in left in it", async () => {
    const code = await Bun.file(bundle).text()
    expect(code).not.toMatch(/["']node:[a-z_/]+["']/)
  })

  test("answers a run message with the response, the routes and the console output", async () => {
    const worker = new Worker(bundle)
    try {
      const result = await new Promise<RunResult & { id: number }>((resolve, reject) => {
        worker.onmessage = (event) => resolve(event.data)
        worker.onerror = (event) => reject(new Error(event.message))
        worker.postMessage({
          type: "run",
          id: 7,
          fresh: true,
          project: PLAYGROUND_TEMPLATES[0],
          requests: [{ method: "GET", path: "/hello/ada", headers: {} }],
        })
      })
      expect(result.id).toBe(7)
      expect(result.routes).toEqual([
        { method: "GET", path: "/health" },
        { method: "GET", path: "/hello/:name" },
      ])
      expect(result.outcomes[0]).toMatchObject({
        ok: true,
        response: { status: 200, body: '{"hello":"ada"}' },
      })
    } finally {
      worker.terminate()
    }
  })
})
