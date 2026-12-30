import { describe, expect, test } from "bun:test"
import { authTransport } from "../auth.ts"
import type { Transport, TransportRequest } from "../types.ts"

/** A server that accepts one token, and records what it was sent. */
function server(valid: { token: string }) {
  const seen: (string | undefined)[] = []
  const transport: Transport = {
    async request(input: TransportRequest) {
      await Bun.sleep(1)
      const auth = input.headers?.authorization
      seen.push(auth)
      const ok = auth === `Bearer ${valid.token}`
      return { status: ok ? 200 : 401, data: ok ? "ok" : "no", headers: new Headers() }
    },
  }
  return { transport, seen }
}

const get: TransportRequest = { method: "GET", url: "/me" }

describe("authTransport", () => {
  test("sends the token, and nothing when signed out", async () => {
    const { transport, seen } = server({ token: "a1" })
    let token: string | null = "a1"
    const api = authTransport(transport, { getToken: () => token, refresh: async () => null })
    expect((await api.request(get)).status).toBe(200)
    token = null
    expect((await api.request(get)).status).toBe(401)
    expect(seen).toEqual(["Bearer a1", undefined])
  })

  test("requests refused together renew once, and all succeed", async () => {
    const valid = { token: "a2" }
    const { transport } = server(valid)
    let token: string | null = "a1"
    let refreshes = 0
    const api = authTransport(transport, {
      getToken: () => token,
      refresh: async () => {
        refreshes++
        await Bun.sleep(5)
        token = "a2"
        return token
      },
    })
    const results = await Promise.all(Array.from({ length: 8 }, () => api.request(get)))
    expect(results.map((r) => r.status)).toEqual(Array(8).fill(200))
    expect(refreshes).toBe(1)
    // A later expiry renews again.
    valid.token = "a3"
    token = "a2"
    const again = authTransport(transport, {
      getToken: () => token,
      refresh: async () => (token = "a3"),
    })
    expect((await again.request(get)).status).toBe(200)
  })

  test("a request that was in flight during a renewal uses the new token without renewing again", async () => {
    const { transport } = server({ token: "a2" })
    let token: string | null = "a1"
    let refreshes = 0
    const api = authTransport(transport, {
      getToken: () => token,
      refresh: async () => {
        refreshes++
        return (token = "a2")
      },
    })
    const slow = api.request(get)
    await api.request(get)
    expect((await slow).status).toBe(200)
    expect(refreshes).toBe(1)
  })

  test("a session that can't be renewed signs out once and returns the 401", async () => {
    const { transport } = server({ token: "never" })
    let signOuts = 0
    const api = authTransport(transport, {
      getToken: () => "a1",
      refresh: async () => null,
      onSignOut: () => void signOuts++,
    })
    const results = await Promise.all([api.request(get), api.request(get), api.request(get)])
    expect(results.map((r) => r.status)).toEqual([401, 401, 401])
    expect(signOuts).toBe(1)
  })

  test("a failed renewal fails the request and keeps the user signed in", async () => {
    const { transport } = server({ token: "never" })
    let signOuts = 0
    const api = authTransport(transport, {
      getToken: () => "a1",
      refresh: async () => {
        throw new Error("offline")
      },
      onSignOut: () => void signOuts++,
    })
    await expect(api.request(get)).rejects.toThrow("offline")
    expect(signOuts).toBe(0)
  })

  test("retries once, even if the new token is refused too", async () => {
    const { transport, seen } = server({ token: "never" })
    let token = "a1"
    const api = authTransport(transport, {
      getToken: () => token,
      refresh: async () => (token = "a2"),
    })
    expect((await api.request(get)).status).toBe(401)
    expect(seen).toEqual(["Bearer a1", "Bearer a2"])
  })

  test("doesn't resend a stream", async () => {
    const { transport, seen } = server({ token: "a2" })
    let refreshes = 0
    const api = authTransport(transport, {
      getToken: () => "a1",
      refresh: async () => {
        refreshes++
        return "a2"
      },
    })
    const body = new ReadableStream()
    expect((await api.request({ method: "POST", url: "/upload", body })).status).toBe(401)
    expect(seen).toHaveLength(1)
    expect(refreshes).toBe(0)
  })
})
