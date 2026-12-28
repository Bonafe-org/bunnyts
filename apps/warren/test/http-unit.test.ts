import { describe, expect, test } from "bun:test"
import type { SQL } from "bun"
import { createApp } from "../src/http/app.ts"

// A database that fails the test if anything reaches it.
const noDb = (() => {
  throw new Error("database must not be touched")
}) as unknown as SQL

describe("http without a database", () => {
  const app = createApp({ sql: noDb })

  test("healthz needs no auth", async () => {
    const res = await app(new Request("http://w/healthz"))
    expect(res.status).toBe(200)
  })

  test.each([
    ["no header", undefined],
    ["wrong scheme", "Basic abc"],
    ["malformed token", "Bearer short"],
  ])("401 before any lookup: %s", async (_, authorization) => {
    const res = await app(
      new Request("http://w/v1/projects", {
        method: "POST",
        headers: authorization === undefined ? {} : { authorization },
        body: "{}",
      }),
    )
    expect(res.status).toBe(401)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("unauthenticated")
  })

  test("unexpected failures return a generic 500 with no detail", async () => {
    const res = await app(
      new Request("http://w/v1/projects", {
        headers: { authorization: `Bearer ${"a".repeat(40)}` },
      }),
    )
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain("database must not be touched")
  })
})
