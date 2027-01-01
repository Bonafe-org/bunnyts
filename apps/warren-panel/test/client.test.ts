// The browser client: where it will send a token, and what it puts on the wire.
import { afterEach, describe, expect, test } from "bun:test"
import { ApiError, PanelClient, reachable, warrenBaseUrl } from "../src/client.ts"

const TOKEN = "wrn_test-token-value-0001"
const PROJECT = "0198f3a2-7b1c-7d4e-9a10-3c5e7f9b1d2f"
const TASK = "0198f3a2-7b1c-7d4e-9a10-3c5e7f9b1d30"

interface Seen {
  readonly url: string
  readonly init: RequestInit
}

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function answer(status: number, body: unknown, headers: Record<string, string> = {}): Seen[] {
  const seen: Seen[] = []
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    seen.push({ url, init })
    return new Response(JSON.stringify(body), { status, headers })
  }) as unknown as typeof fetch
  return seen
}

describe("where a token may go", () => {
  test("this machine over http, anything else only over https", () => {
    for (const ok of [
      "http://127.0.0.1:7500",
      "http://localhost:7500/",
      "http://[::1]:7500",
      "https://warren.example",
      " https://warren.example/base/ ",
    ]) {
      expect("url" in warrenBaseUrl(ok)).toBe(true)
    }
    expect(warrenBaseUrl("https://warren.example/base/")).toEqual({
      url: "https://warren.example/base",
    })
    for (const bad of [
      "http://warren.example",
      "http://192.168.1.10:7500",
      "http://127.0.0.1.evil.example:7500",
      "ws://127.0.0.1:7500",
      "javascript:alert(1)",
      "warren.example",
      "",
      `https://user:${TOKEN}@warren.example`,
      "https://warren.example/?next=https://evil.example",
      "https://warren.example/#x",
    ]) {
      const r = warrenBaseUrl(bad)
      expect("problem" in r).toBe(true)
      expect(JSON.stringify(r)).not.toContain(TOKEN)
      expect(() => new PanelClient(bad, TOKEN)).toThrow()
    }
  })

  test("the token is sent in the header only, without cookies, redirects or a referrer", async () => {
    const seen = answer(200, { workers: [] })
    await new PanelClient("http://127.0.0.1:7500", TOKEN).workers(PROJECT)
    expect(seen).toHaveLength(1)
    const { url, init } = seen[0]!
    expect(url).toBe(`http://127.0.0.1:7500/v1/projects/${PROJECT}/workers`)
    expect(url).not.toContain(TOKEN)
    expect(init.headers).toEqual({ authorization: `Bearer ${TOKEN}` })
    expect(init.redirect).toBe("error")
    expect(init.credentials).toBe("omit")
    expect(init.referrerPolicy).toBe("no-referrer")
    expect(init.body).toBeUndefined()
  })

  test("the client does not show its token when printed, listed or serialised", () => {
    const client = new PanelClient("http://127.0.0.1:7500", TOKEN)
    const shown = [
      JSON.stringify(client),
      Bun.inspect(client),
      String(client),
      Object.keys(client).join(),
      JSON.stringify(Object.getOwnPropertyNames(client)),
      JSON.stringify({ ...client }),
    ].join("\n")
    expect(shown).not.toContain(TOKEN)
  })

  test("only an id can become part of a path", async () => {
    const seen = answer(200, {})
    const client = new PanelClient("http://127.0.0.1:7500", TOKEN)
    for (const id of ["../../actors", `${PROJECT}/members/x`, `${PROJECT}?limit=1`, "", "x"]) {
      await expect(client.project(id)).rejects.toBeInstanceOf(ApiError)
      await expect(client.task(PROJECT, id)).rejects.toBeInstanceOf(ApiError)
      await expect(client.decide(PROJECT, id, "approve")).rejects.toBeInstanceOf(ApiError)
    }
    expect(seen).toHaveLength(0)
  })
})

describe("what it asks for", () => {
  test("events are paged with the given position", async () => {
    const seen = answer(200, { events: [], next: "41" })
    const page = await new PanelClient("http://127.0.0.1:7500", TOKEN).events(PROJECT, "41", 500)
    expect(page).toEqual({ events: [], next: "41" })
    expect(seen[0]!.url).toBe(
      `http://127.0.0.1:7500/v1/projects/${PROJECT}/events?after=41&limit=500`,
    )
  })

  test("a decision is a POST to the task, with a note only when there is one", async () => {
    const seen = answer(200, { task: {} })
    const client = new PanelClient("http://127.0.0.1:7500", TOKEN)
    await client.decide(PROJECT, TASK, "approve")
    await client.decide(PROJECT, TASK, "reject", "not this one")
    expect(seen.map((s) => [s.init.method, s.url.split("/").at(-1), s.init.body])).toEqual([
      ["POST", "approve", undefined],
      ["POST", "reject", JSON.stringify({ note: "not this one" })],
    ])
  })

  test("a message carries its own id, so sending again stores nothing new", async () => {
    const id = "0198f3a2-7b1c-7d4e-9a10-3c5e7f9b1d31"
    const to = { kind: "task", taskId: TASK } as const
    const seen = answer(201, { intervention: { id, to, text: "wait", by: "p", at: "t" } })
    const sent = await new PanelClient("http://127.0.0.1:7500", TOKEN).sendMessage(PROJECT, {
      id,
      to,
      text: "wait",
    })
    expect(sent.id).toBe(id)
    expect(seen[0]!.url).toBe(`http://127.0.0.1:7500/v1/projects/${PROJECT}/interventions`)
    expect(JSON.parse(String(seen[0]!.init.body))).toEqual({
      id,
      kind: "message",
      to,
      text: "wait",
    })
    expect(seen[0]!.init.headers).toEqual({
      authorization: `Bearer ${TOKEN}`,
      "content-type": "application/json",
    })
  })

  test("a refusal becomes an error with the code and when to come back, not the body", async () => {
    answer(429, { error: { code: "rate_limited", message: `no ${TOKEN}` } }, { "retry-after": "7" })
    const err = await new PanelClient("http://127.0.0.1:7500", TOKEN)
      .workers(PROJECT)
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 429, code: "rate_limited", retryAfterSeconds: 7 })
    expect(String(err)).not.toContain(TOKEN)
    expect((err as ApiError).permanent).toBe(false)
  })
})

describe("finding a Warren", () => {
  test("yes only when the probe answers; never a token, never an error", async () => {
    const seen = answer(200, { ok: true })
    expect(await reachable("http://127.0.0.1:7500")).toBe(true)
    expect(seen[0]!.url).toBe("http://127.0.0.1:7500/healthz")
    expect(seen[0]!.init.headers).toBeUndefined()

    answer(503, {})
    expect(await reachable("http://127.0.0.1:7500")).toBe(false)
    globalThis.fetch = (async () => {
      throw new TypeError("Failed to fetch")
    }) as unknown as typeof fetch
    expect(await reachable("http://127.0.0.1:7500")).toBe(false)
    expect(await reachable("http://warren.example")).toBe(false)
  })
})
