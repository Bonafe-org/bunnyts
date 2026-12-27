import { describe, expect, test } from "bun:test"
import { toRouteTable } from "@bunnyts/client"

process.env.SESSION_SECRET ??= "test-only-secret-test-only-secret"
const { default: app } = await import("../src/app.ts")
const { router } = await import("../src/router.ts")

/** A visitor that keeps cookies and echoes the CSRF token, as the web client does. */
function visitor() {
  const cookies = new Map<string, string>()
  return async (method: string, path: string, body?: unknown): Promise<Response> => {
    const res = await app.fetch(
      new Request(`http://localhost${path}`, {
        method,
        headers: {
          cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
          "x-csrf-token": cookies.get("csrf") ?? "",
          "content-type": "application/json",
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    )
    for (const cookie of res.headers.getSetCookie()) {
      const [pair = ""] = cookie.split(";")
      const at = pair.indexOf("=")
      cookies.set(pair.slice(0, at), pair.slice(at + 1))
    }
    return res
  }
}

const demo = { email: "demo@example.com", password: "demo-password" }

describe("api", () => {
  test("GET /health returns ok", async () => {
    expect((await visitor()("GET", "/health")).status).toBe(200)
  })

  test("notes need a session, and belong to it", async () => {
    const visit = visitor()
    expect((await visit("GET", "/notes")).status).toBe(401)
    expect((await visit("POST", "/auth/login", { ...demo, password: "nope" })).status).toBe(401)
    expect((await visit("POST", "/auth/login", demo)).status).toBe(200)
    expect((await visit("POST", "/notes", { title: "" })).status).toBe(400)
    expect((await visit("POST", "/notes", { title: "First" })).status).toBe(201)
    expect(await (await visit("GET", "/notes")).json()).toMatchObject([{ title: "First" }])
    expect((await visit("POST", "/auth/logout")).status).toBe(204)
    expect((await visit("GET", "/notes")).status).toBe(401)
  })

  test("the web client's route table is up to date (else run `bun run routes`)", async () => {
    const table: unknown = await Bun.file(
      new URL("../web/lib/api/routes.json", import.meta.url),
    ).json()
    expect(table).toEqual(toRouteTable(router))
  })
})
