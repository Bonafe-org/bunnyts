/**
 * Smoke tests for the in-app registry routes.
 *
 * The handlers are plain async functions that return `Response`, so we can
 * exercise them directly without spinning up Next's dev/runtime — much
 * faster + lets these run as part of the workspace `bun test` invocation.
 */

import { describe, expect, spyOn, test } from "bun:test"
import { GET as healthzGET } from "../app/healthz/route"
import { GET as componentGET } from "../app/r/[file]/route"
import { GET as indexGET } from "../app/r/index.json/route"
import { GET as schemaAliasGET } from "../app/schema.json/route"
import { GET as schemaGET } from "../app/schema/[file]/route"
import { GET as mcpGET, POST as mcpPOST } from "../app/mcp/route"
import { errorForCaller, rpcError } from "../lib/mcp-docs"
import { loadManifests } from "../lib/manifests"
import { FLAT_DOCS } from "../lib/docs"
import { getPackagePerf } from "../lib/package-perf"
import { REGISTRY_INDEX } from "../lib/registry-data"

const dummyReq = new Request("http://localhost/")

function ctx(file: string): { params: Promise<{ file: string }> } {
  return { params: Promise.resolve({ file }) }
}

describe("loadManifests", () => {
  test("returns a non-empty index", async () => {
    const { index, byName } = await loadManifests()
    expect(index.components.length).toBeGreaterThan(0)
    expect(byName.size).toBe(index.components.length)
    for (const c of index.components) expect(byName.has(c.name)).toBe(true)
  })

  test("includes core", async () => {
    const { byName } = await loadManifests()
    expect(byName.has("core")).toBe(true)
  })
})

describe("/r", () => {
  test("/r/index.json returns the catalog with $schema", async () => {
    const res = await indexGET()
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toContain("s-maxage=300")
    const body = (await res.json()) as { $schema: string; schema: 1; components: unknown[] }
    expect(body.$schema).toBe("https://bunnyts.bonafe.org/schema/registry.json")
    expect(body.components.length).toBeGreaterThan(0)
  })

  test("/r/<name>.json returns the latest manifest", async () => {
    const res = await componentGET(dummyReq, ctx("core.json"))
    expect(res.status).toBe(200)
    const body = (await res.json()) as { name: string; version: string }
    expect(body.name).toBe("core")
    expect(body.version).toMatch(/^\d/)
  })

  test("/r/<name>@<version>.json returns immutable manifest", async () => {
    const live = await (await componentGET(dummyReq, ctx("core.json"))).json()
    const v = (live as { version: string }).version
    const res = await componentGET(dummyReq, ctx(`core@${v}.json`))
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toContain("immutable")
  })

  test("/r/<name>@<bad>.json 404s with the latest hint", async () => {
    const res = await componentGET(dummyReq, ctx("core@9.9.9.json"))
    expect(res.status).toBe(404)
    const body = (await res.json()) as { error: string; latest: string }
    expect(body.error).toContain("9.9.9")
    expect(body.latest).toMatch(/^\d/)
  })

  test("/r/<unknown>.json 404s", async () => {
    const res = await componentGET(dummyReq, ctx("nope-not-real.json"))
    expect(res.status).toBe(404)
  })
})

describe("component titles", () => {
  test("every component has a unique display name", () => {
    const missing = REGISTRY_INDEX.components.filter((c) => !c.title).map((c) => c.name)
    expect(missing).toEqual([])
    const titles = REGISTRY_INDEX.components.map((c) => c.title)
    expect(new Set(titles).size).toBe(titles.length)
  })
})

describe("/schema", () => {
  test("/schema.json (alias) is the bunny-config schema", async () => {
    const res = schemaAliasGET()
    expect(res.status).toBe(200)
    const body = (await res.json()) as { title: string }
    expect(body.title).toBe("bunny.config.json")
  })

  test("/schema/registry.json", async () => {
    const res = await schemaGET(dummyReq, ctx("registry.json"))
    expect(res.status).toBe(200)
  })

  test("/schema/<unknown>.json 404s", async () => {
    const res = await schemaGET(dummyReq, ctx("doesnt-exist.json"))
    expect(res.status).toBe(404)
  })
})

describe("/healthz", () => {
  test("returns 200 ok", async () => {
    const res = healthzGET()
    expect(res.status).toBe(200)
    const body = (await res.json()) as { ok: boolean }
    expect(body.ok).toBe(true)
  })
})

describe("/mcp", () => {
  test("GET returns the help/tool catalog", async () => {
    const res = await mcpGET()
    expect(res.status).toBe(200)
    const body = (await res.json()) as { tools: { name: string }[] }
    const names = body.tools.map((t) => t.name)
    expect(names).toContain("listComponents")
    expect(names).toContain("searchComponent")
    expect(names).toContain("getComponent")
    expect(names).toContain("previewComponent")
    expect(names).toContain("getReadme")
  })

  test("POST tools/list", async () => {
    const req = new Request("http://localhost/mcp", {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    })
    const res = await mcpPOST(req)
    const body = (await res.json()) as { result: { tools: { name: string }[] } }
    expect(body.result.tools.length).toBeGreaterThanOrEqual(5)
  })

  test("POST tools/call searchComponent", async () => {
    const req = new Request("http://localhost/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "searchComponent", arguments: { q: "cors" } },
      }),
    })
    const res = await mcpPOST(req)
    const body = (await res.json()) as { result: { content: { text: string }[] } }
    const items = JSON.parse(body.result.content[0]!.text) as { name: string }[]
    expect(items.some((c) => c.name === "cors")).toBe(true)
  })

  test("POST tools/call getComponent core", async () => {
    const req = new Request("http://localhost/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "getComponent", arguments: { name: "core" } },
      }),
    })
    const res = await mcpPOST(req)
    const body = (await res.json()) as { result: { content: { text: string }[] } }
    const m = JSON.parse(body.result.content[0]!.text) as {
      name: string
      files: unknown[]
    }
    expect(m.name).toBe("core")
    expect(Array.isArray(m.files)).toBe(true)
    expect(m.files.length).toBeGreaterThan(0)
  })

  test("POST tools/call previewComponent includes perf metadata", async () => {
    const req = new Request("http://localhost/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "previewComponent", arguments: { name: "cors" } },
      }),
    })
    const res = await mcpPOST(req)
    const body = (await res.json()) as { result: { content: { text: string }[] } }
    const preview = JSON.parse(body.result.content[0]!.text) as {
      name: string
      perf?: { tier: string; scope: string; bundle: { minKb: number; gzipKb: number } }
    }
    expect(preview.name).toBe("cors")
    expect(preview.perf?.scope).toBe("hot-path")
    expect(preview.perf?.bundle.minKb).toBeGreaterThan(0)
  })
})

describe("/mcp documentation tools", () => {
  const post = (body: unknown) =>
    mcpPOST(new Request("http://localhost/mcp", { method: "POST", body: JSON.stringify(body) }))
  const call = async (name: string, args: Record<string, unknown>) => {
    const res = await post({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    })
    return (await res.json()) as {
      result?: { content: { text: string }[] }
      error?: { code: number; message: string }
    }
  }
  const payload = <T>(body: Awaited<ReturnType<typeof call>>) =>
    JSON.parse(body.result!.content[0]!.text) as T

  test("initialize answers with a protocol version the client asked for, or the newest", async () => {
    const asked = await post({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05" },
    })
    expect(
      ((await asked.json()) as { result: { protocolVersion: string } }).result.protocolVersion,
    ).toBe("2024-11-05")
    const unknown = await post({
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
      params: { protocolVersion: "1999-01-01" },
    })
    const body = (await unknown.json()) as {
      result: { protocolVersion: string; capabilities: { tools: object }; instructions: string }
    }
    expect(body.result.protocolVersion).toBe("2025-06-18")
    expect(body.result.capabilities.tools).toEqual({})
    expect(body.result.instructions).toContain("searchDocs")
  })

  test("a notification gets 202 and no body; ping answers", async () => {
    const res = await post({ jsonrpc: "2.0", method: "notifications/initialized" })
    expect(res.status).toBe(202)
    expect(await res.text()).toBe("")
    const ping = await post({ jsonrpc: "2.0", id: 9, method: "ping" })
    expect(await ping.json()).toEqual({ jsonrpc: "2.0", id: 9, result: {} })
  })

  test("a message that is not a request is refused", async () => {
    for (const bad of ["[]", "null", '{"jsonrpc":"2.0","id":1}', "not json"]) {
      const res = await mcpPOST(new Request("http://localhost/mcp", { method: "POST", body: bad }))
      expect(res.status).toBe(400)
    }
  })

  test("listDocs lists guides, packages and lessons, and filters by kind", async () => {
    type Page = { kind: string; url: string; markdown: string; title: string }
    const all = payload<Page[]>(await call("listDocs", {}))
    expect(new Set(all.map((page) => page.kind))).toEqual(new Set(["doc", "package", "lesson"]))
    const lessons = payload<Page[]>(await call("listDocs", { kind: "lesson" }))
    expect(lessons).toHaveLength(9)
    expect(lessons[0]).toMatchObject({
      url: "https://bunnyts.bonafe.org/learn/start/setup",
      markdown: "https://bunnyts.bonafe.org/learn/start/setup.md",
    })
    expect((await call("listDocs", { kind: "secrets" })).error?.code).toBe(-32602)
  })

  test("searchDocs finds a page and a section, within its limits", async () => {
    type Hit = {
      kind: string
      title: string
      heading?: string
      path: string
      url: string
      snippet: string
    }
    const hits = payload<Hit[]>(await call("searchDocs", { q: "cors" }))
    expect(hits[0]).toMatchObject({ kind: "package", path: "/docs/packages/cors" })
    expect(hits.length).toBeLessThanOrEqual(8)

    const one = payload<Hit[]>(await call("searchDocs", { q: "middleware", limit: 1 }))
    expect(one).toHaveLength(1)
    const many = payload<Hit[]>(await call("searchDocs", { q: "middleware", limit: 5000 }))
    expect(many.length).toBeLessThanOrEqual(12)
    const lessons = payload<Hit[]>(await call("searchDocs", { q: "middleware", kind: "lesson" }))
    expect(lessons.length).toBeGreaterThan(0)
    expect(lessons.every((hit) => hit.kind === "lesson")).toBe(true)

    // A very long query is cut, not run in full.
    expect((await call("searchDocs", { q: "x".repeat(100_000) })).result).toBeDefined()
    expect((await call("searchDocs", { q: "   " })).error?.code).toBe(-32602)
    expect((await call("searchDocs", {})).error?.code).toBe(-32602)
  })

  test("getDoc returns the page the site serves as Markdown, by path or by URL", async () => {
    type Doc = { kind: string; title: string; url: string; content: string }
    const guide = payload<Doc>(await call("getDoc", { path: "/docs/routing" }))
    expect(guide.content.startsWith("# Routing")).toBe(true)
    for (const path of [
      "docs/routing",
      "/docs/routing.md",
      "/docs/routing/",
      "https://bunnyts.bonafe.org/docs/routing.md#verb-methods",
    ]) {
      expect(payload<Doc>(await call("getDoc", { path })).content).toBe(guide.content)
    }
    expect(payload<Doc>(await call("getDoc", { path: "/docs" })).title).toBe("Introduction")

    const lesson = payload<Doc>(await call("getDoc", { path: "/learn/start/first-route" }))
    expect(lesson.kind).toBe("lesson")
    expect(lesson.content).toContain("### Checks")
    expect(lesson.content).toContain("### One solution")
  })

  test("getDoc only reads pages it knows; a path is looked up, never opened", async () => {
    for (const path of [
      "/../../etc/passwd",
      "/docs/../../package.json",
      "file:///etc/passwd",
      "https://example.com/docs/routing",
      "/docs/nope",
      "",
      "x".repeat(5000),
    ]) {
      const body = await call("getDoc", { path })
      expect(body.result).toBeUndefined()
      expect(body.error?.code).toBe(-32602)
    }
    expect((await call("getDoc", { path: 42 })).error?.code).toBe(-32602)
  })

  test("only errors written for the caller reach the caller", () => {
    const logged = spyOn(console, "error").mockImplementation(() => {})
    try {
      expect(errorForCaller(rpcError(-32602, "name must be a string"))).toEqual({
        code: -32602,
        message: "name must be a string",
      })
      const internal = new TypeError("ENOENT: no such file, open '/var/task/content/docs/x.mdx'")
      expect(errorForCaller(internal)).toEqual({ code: -32603, message: "internal error" })
      expect(errorForCaller("boom")).toEqual({ code: -32603, message: "internal error" })
      expect(errorForCaller(null)).toEqual({ code: -32603, message: "internal error" })
      // It is still logged for whoever runs the site.
      expect(logged).toHaveBeenCalledTimes(3)
    } finally {
      logged.mockRestore()
    }
  })

  test("a malformed tools/call is refused without an internal message", async () => {
    const broken = await post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: 7 })
    const answer = (await broken.json()) as { error: { code: number; message: string } }
    expect(answer.error.code).toBe(-32601)
    const noArgs = await post({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "getDoc", arguments: null },
    })
    expect(((await noArgs.json()) as { error: { code: number } }).error.code).toBe(-32602)
  })
})

describe("package perf telemetry", () => {
  test("every documented package has a valid perf entry", () => {
    const packageDocs = FLAT_DOCS.filter((d) => d.slug.startsWith("packages/"))
    expect(packageDocs.length).toBeGreaterThan(50)
    const missing: string[] = []
    for (const doc of packageDocs) {
      const name = doc.slug.slice("packages/".length)
      const perf = getPackagePerf(name)
      if (!perf) {
        missing.push(name)
        continue
      }
      expect(["zero", "sub-us", "us", "route", "io"]).toContain(perf.tier)
      expect(["hot-path", "route", "boot", "dev", "io"]).toContain(perf.scope)
      expect(perf.bundle.minKb).toBeGreaterThanOrEqual(0)
      expect(perf.bundle.gzipKb).toBeGreaterThanOrEqual(0)
      expect(perf.bundle.externalDeps).toBeGreaterThanOrEqual(0)
      expect(Array.isArray(perf.tags)).toBe(true)
    }
    expect(missing).toEqual([])
  })

  test("registry index and component manifests expose perf metadata", async () => {
    const idx = (await (await indexGET()).json()) as {
      components: { name: string; perf?: { tier: string; bundle: { minKb: number } } }[]
    }
    const corsIdx = idx.components.find((c) => c.name === "cors")
    expect(corsIdx?.perf?.tier).toBe("sub-us")
    expect(corsIdx?.perf?.bundle.minKb).toBeGreaterThan(0)

    const comp = (await (await componentGET(dummyReq, ctx("cors.json"))).json()) as {
      perf?: { tier: string; runtime: { overheadUs: number | null } }
    }
    expect(comp.perf?.tier).toBe("sub-us")
    expect(typeof comp.perf?.runtime.overheadUs).toBe("number")
  })
})
