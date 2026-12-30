/** The lab's measuring tools: the load generator reports what happened, and the gate can fail. */

import { afterAll, describe, expect, test } from "bun:test"
import { runHttpLoad } from "../http-load.ts"
import { judge } from "../lab/regression.ts"
import { rawRequest } from "../lab/servers.ts"

const seen: string[] = []
const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  routes: {
    "/a": () => new Response("a"),
    "/b": () => new Response("b"),
    "/fail": () => new Response("no", { status: 500 }),
    "/size": { POST: async (req) => new Response(String((await req.text()).length)) },
  },
  fetch: () => new Response("lost", { status: 404 }),
})
const port = server.port as number
afterAll(() => server.stop(true))

describe("runHttpLoad", () => {
  test("goes through the whole list of requests", async () => {
    const counted = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: (req) => {
        seen.push(new URL(req.url).pathname)
        return new Response("ok")
      },
    })
    const requests = ["/a", "/b", "/c"].map((path) => rawRequest({ method: "GET", path }))
    const result = await runHttpLoad(counted.port as number, requests, 100, 1, 1)
    await counted.stop(true)
    expect(result.count).toBeGreaterThan(5)
    expect(seen.slice(0, 6)).toEqual(["/a", "/b", "/c", "/a", "/b", "/c"])
    expect(result.serverErrors).toBe(0)
    expect(result.brokenConnections).toBe(0)
  })

  test("counts answers of 500 and above", async () => {
    const requests = ["/a", "/fail"].map((path) => rawRequest({ method: "GET", path }))
    const result = await runHttpLoad(port, requests, 100, 1, 1)
    expect(Math.abs(result.serverErrors - result.count / 2)).toBeLessThanOrEqual(1)
  })

  test("sends a body larger than the socket's buffer", async () => {
    const body = "x".repeat(4 * 2 ** 20)
    const result = await runHttpLoad(
      port,
      rawRequest({ method: "POST", path: "/size", body }),
      500,
      1,
      1,
    )
    expect(result.count).toBeGreaterThan(0)
    expect(result.brokenConnections).toBe(0)
  })

  test("reports a server that hangs up", async () => {
    const rude = Bun.listen({
      port: 0,
      hostname: "127.0.0.1",
      socket: { data: (socket) => void socket.end() },
    })
    const request = rawRequest({ method: "GET", path: "/" })
    const result = await runHttpLoad(rude.port, request, 200, 3, 1)
    rude.stop(true)
    expect(result.count).toBe(0)
    expect(result.brokenConnections).toBe(3)
  })
})

describe("judge", () => {
  const before = Array.from({ length: 40 }, (_, i) => 1000 + (i % 7) * 10)

  test("passes the same speed, and a slowdown under the limit", () => {
    expect(judge("json", before, [...before].reverse(), 0.1).slower).toBe(false)
    const little = before.map((value) => value * 1.05)
    expect(judge("json", before, little, 0.1).slower).toBe(false)
  })

  test("fails a clear slowdown", () => {
    const slow = before.map((value) => value * 1.3)
    const verdict = judge("json", before, slow, 0.1)
    expect(verdict.slower).toBe(true)
    expect(verdict.estimate).toBeCloseTo(0.3)
  })

  test("does not fail on a slowdown it is not sure of", () => {
    const noisy = before.map((value, i) => value * (i % 2 ? 0.8 : 1.5))
    expect(judge("json", before, noisy, 0.1).slower).toBe(false)
  })
})
