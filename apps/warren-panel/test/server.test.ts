// The local server: what the page is allowed to do, and that it serves only its own files.
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { contentSecurityPolicy, type PanelServer, startPanelServer } from "../src/server.ts"

describe("content security policy", () => {
  const policy = contentSecurityPolicy(["http://127.0.0.1:2999", "https://warren.example/base"])

  test("the page may call its own server and the listed Warrens, by origin", () => {
    expect(policy).toContain("connect-src 'self' http://127.0.0.1:2999 https://warren.example;")
  })

  test("no script from anywhere else, no frames, no forms posting away", () => {
    expect(policy).toContain("default-src 'none'")
    expect(policy).toContain("script-src 'self';")
    expect(policy).not.toMatch(/script-src[^;]*unsafe/)
    expect(policy).toContain("frame-ancestors 'none'")
    expect(policy).toContain("form-action 'none'")
    expect(policy).toContain("base-uri 'none'")
  })

  test("pictures come from this page or GitHub's avatar host, nowhere else", () => {
    expect(policy).toContain("img-src 'self' data: https://avatars.githubusercontent.com;")
    expect(policy).not.toMatch(/img-src[^;]*\*/)
  })

  test("an address a token could not be sent to is refused at start", () => {
    for (const bad of ["http://warren.example", "*", "https://*.example/x?y", ""]) {
      expect(() => contentSecurityPolicy([bad])).toThrow()
    }
  })
})

describe("serving", () => {
  let directory: string
  let outside: string
  let server: PanelServer

  beforeAll(async () => {
    outside = await mkdtemp(join(tmpdir(), "warren-panel-"))
    directory = join(outside, "dist")
    await Bun.write(join(directory, "index.html"), "<!doctype html><title>panel</title>")
    await Bun.write(join(directory, "chunk-abc.js"), "export {}")
    await writeFile(join(outside, "secret.txt"), "not for the page")
    server = await startPanelServer({
      directory,
      port: 0,
      warrenUrls: ["http://127.0.0.1:2999"],
    })
  })
  afterAll(async () => {
    await server[Symbol.asyncDispose]()
    await rm(outside, { recursive: true, force: true })
  })

  test("it listens on this machine only", () => {
    expect(new URL(server.url).hostname).toBe("127.0.0.1")
  })

  test("the page and its files come with the policy and are never cached", async () => {
    for (const path of ["/", "/index.html", "/chunk-abc.js", "/config.json"]) {
      const res = await fetch(`${server.url}${path}`)
      expect(res.status).toBe(200)
      expect(res.headers.get("content-security-policy")).toContain("default-src 'none'")
      expect(res.headers.get("x-content-type-options")).toBe("nosniff")
      expect(res.headers.get("cache-control")).toBe("no-store")
      expect(res.headers.get("referrer-policy")).toBe("no-referrer")
    }
    expect((await fetch(`${server.url}/chunk-abc.js`)).headers.get("content-type")).toContain(
      "text/javascript",
    )
    expect(await (await fetch(`${server.url}/config.json`)).json()).toEqual({
      warrenUrls: ["http://127.0.0.1:2999"],
    })
  })

  test("nothing outside the built page can be asked for", async () => {
    for (const path of [
      "/../secret.txt",
      "/..%2fsecret.txt",
      "/%2e%2e/secret.txt",
      "/..\\secret.txt",
      "//secret.txt",
      "/dist/index.html",
      "/nope.js",
    ]) {
      const res = await fetch(`${server.url}${path}`)
      expect(res.status).toBe(404)
      expect(await res.text()).not.toContain("not for the page")
    }
  })

  test("it only answers reads", async () => {
    for (const method of ["POST", "PUT", "DELETE"]) {
      const res = await fetch(`${server.url}/`, { method })
      expect(res.status).toBe(405)
    }
  })
})
