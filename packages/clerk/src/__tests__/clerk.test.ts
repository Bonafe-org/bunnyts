import { describe, expect, test } from "bun:test"
import { generateKeyPairSync, sign } from "node:crypto"
import { createClerkClient } from "@clerk/backend"
import { Bunny } from "@bunnyts/core"
import { clerk, requireSession } from "../index.ts"

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 })
const other = generateKeyPairSync("rsa", { modulusLength: 2048 })
const jwtKey = keys.publicKey.export({ type: "spki", format: "pem" }).toString()
const client = createClerkClient({
  secretKey: "sk_test_unused",
  publishableKey: `pk_test_${Buffer.from("example.clerk.accounts.dev$").toString("base64")}`,
  telemetry: { disabled: true },
})

// Clerk marks session tokens with this, and refuses other kinds, such as OAuth tokens.
const SESSION = "cl_B7d4PD111AAA"

function token(claims: Record<string, unknown> = {}, key = keys.privateKey, cat?: string): string {
  const now = Math.floor(Date.now() / 1000)
  const part = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString("base64url")
  const input = `${part({ alg: "RS256", typ: "JWT", kid: "k1", cat: cat ?? SESSION })}.${part({
    iss: "https://example.clerk.accounts.dev",
    sub: "user_ada",
    sid: "sess_1",
    azp: "https://example.com",
    iat: now - 5,
    nbf: now - 5,
    exp: now + 60,
    ...claims,
  })}`
  return `${input}.${sign("RSA-SHA256", Buffer.from(input), key).toString("base64url")}`
}

const app = new Bunny()
  .use(clerk(client, { authorizedParties: ["https://example.com"], jwtKey }))
  .use(requireSession())
  .get("/me", async ({ ctx }) => ({ id: (await ctx.auth.require()).userId }))
  .post("/me", async ({ ctx, body }) => ({ id: (await ctx.auth.require()).userId, body }))

const call = (bearer?: string, init: RequestInit = {}) =>
  app.fetch(
    new Request("http://local/me", {
      ...init,
      headers: {
        "content-type": "application/json",
        ...(bearer && { authorization: `Bearer ${bearer}` }),
      },
    }),
  )

describe("@bunnyts/clerk", () => {
  test("accepts a valid session token, also after the body was read", async () => {
    expect(await (await call(token())).json()).toEqual({ id: "user_ada" })
    const post = await call(token(), { method: "POST", body: '{"a":1}' })
    expect(await post.json()).toEqual({ id: "user_ada", body: { a: 1 } })
  })

  test("rejects missing, expired, forged, and other sites' tokens", async () => {
    const past = Math.floor(Date.now() / 1000) - 600
    for (const bad of [
      undefined,
      "not-a-token",
      token({ iat: past, nbf: past, exp: past + 60 }),
      token({}, other.privateKey),
      token({ azp: "https://evil.example.com" }),
      token({}, keys.privateKey, "cl_B7d4PD333AAA"),
    ]) {
      expect((await call(bad)).status).toBe(401)
    }
  })

  test("a pending session, such as one without its required two-factor setup, is signed out", async () => {
    expect((await call(token({ sts: "active" }))).status).toBe(200)
    expect((await call(token({ sts: "pending" }))).status).toBe(401)
  })

  test("preserves the HTTP method when calling authenticateRequest", async () => {
    let seenMethod = ""
    const spy = {
      authenticateRequest: async (
        req: Request,
        opts?: Parameters<typeof client.authenticateRequest>[1],
      ) => {
        seenMethod = req.method
        return client.authenticateRequest(req, opts)
      },
    }
    const spyApp = new Bunny()
      .use(clerk(spy, { authorizedParties: ["https://example.com"], jwtKey }))
      .post("/me", async ({ ctx }) => ({ id: (await ctx.auth.require()).userId }))
    const res = await spyApp.fetch(
      new Request("http://local/me", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token()}` },
        body: "{}",
      }),
    )
    expect(res.status).toBe(200)
    expect(seenMethod).toBe("POST")
  })

  test("requires authorizedParties", () => {
    expect(() => clerk(client, { authorizedParties: [] })).toThrow("authorizedParties")
    expect(() => clerk(client, { authorizedParties: [""] })).toThrow("authorizedParties")
    expect(() => clerk(client, {} as never)).toThrow("authorizedParties")
  })

  test("a stricter policy is not answered by a looser one on the same client", async () => {
    const loose = {
      authorizedParties: ["https://example.com", "https://admin.example.com"],
      jwtKey,
    }
    const strict = { authorizedParties: ["https://admin.example.com"], jwtKey }
    const admin = new Bunny()
      .use(clerk(client, strict))
      .use(requireSession())
      .get("/stats", () => ({ ok: true }))
    const mounted = new Bunny().use(clerk(client, loose)).use("/admin", admin)
    const same = new Bunny()
      .use(clerk(client, loose))
      .use(clerk(client, strict))
      .use(requireSession())
      .get("/admin/stats", () => ({ ok: true }))
    const status = async (target: Bunny, azp: string) =>
      (
        await target.fetch(
          new Request("http://local/admin/stats", {
            headers: { authorization: `Bearer ${token({ azp })}` },
          }),
        )
      ).status
    for (const target of [mounted, same] as unknown as Bunny[]) {
      expect(await status(target, "https://example.com")).toBe(401)
      expect(await status(target, "https://admin.example.com")).toBe(200)
    }
  })

  test("the same policy written twice still shares one lookup", async () => {
    let lookups = 0
    const spy = {
      authenticateRequest: async (
        req: Request,
        opts?: Parameters<typeof client.authenticateRequest>[1],
      ) => {
        lookups++
        return client.authenticateRequest(req, opts)
      },
    }
    const a = "https://example.com"
    const b = "https://admin.example.com"
    const team = new Bunny()
      .use(clerk(spy, { authorizedParties: [b, a], jwtKey }))
      .use(requireSession())
      .get("/team", () => ({ ok: true }))
    const root = new Bunny()
      .use(clerk(spy, { authorizedParties: [a, b], jwtKey }))
      .use(requireSession())
      .use(team)
    const res = await root.fetch(
      new Request("http://local/team", { headers: { authorization: `Bearer ${token()}` } }),
    )
    expect(res.status).toBe(200)
    expect(lookups).toBe(1)
  })
})
