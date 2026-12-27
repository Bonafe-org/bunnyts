/** Credential handling that needs no database: masking, throttling, transport rules. */
import { describe, expect, test } from "bun:test"
import { generateToken, hashToken } from "../src/auth.ts"
import { isLoopback, loadConfig } from "../src/config.ts"
import { FailedAuthLimiter } from "../src/http/throttle.ts"
import { Redacted, reveal } from "../src/redacted.ts"
import { assertTokenSafeUrl, Worker } from "../src/workers/client.ts"

const SECRET = "s3cret-Value-9f2c"
const env = {
  WARREN_DATABASE_URL: `postgres://warren:${SECRET}@127.0.0.1:5442/warren`,
  WARREN_NATS_URL: "nats://127.0.0.1:4232",
  WARREN_NATS_USER: "warren",
  WARREN_NATS_PASSWORD: SECRET,
}

describe("Redacted", () => {
  const r = Redacted.make(SECRET)

  test("no way of printing it shows the value", () => {
    const shown = [
      String(r),
      `${r}`,
      r + "",
      JSON.stringify(r),
      JSON.stringify({ nested: { r } }),
      Bun.inspect(r),
      Bun.inspect({ nested: [r] }),
      JSON.stringify({ ...r }),
      JSON.stringify(Object.entries(r)),
      JSON.stringify(Object.getOwnPropertyNames(r)),
      new Error(`failed with ${r}`).message,
    ]
    for (const s of shown) expect(s).not.toContain(SECRET)
    expect(String(r)).toBe("<redacted>")
  })

  test("a copy does not carry the value", () => {
    expect(JSON.stringify(structuredClone({ ...r }))).not.toContain(SECRET)
    expect(reveal(Object.assign({}, r) as never)).not.toBe(SECRET)
  })

  test("only reveal returns it", () => {
    expect(reveal(r)).toBe(SECRET)
    expect(reveal("plain")).toBe("plain")
  })
})

describe("configuration secrets", () => {
  test("printing the whole configuration shows no secret", () => {
    const c = loadConfig(env)
    for (const s of [JSON.stringify(c), Bun.inspect(c, { depth: 10 }), `${c.databaseUrl}`]) {
      expect(s).not.toContain(SECRET)
    }
    expect(reveal(c.databaseUrl)).toContain(SECRET)
    expect(reveal(c.nats.password)).toBe(SECRET)
  })

  test("no configuration error echoes a value", () => {
    const bad = [
      { ...env, WARREN_DATABASE_URL: `mysql://u:${SECRET}@h/db` },
      { ...env, WARREN_HTTP_HOST: "0.0.0.0" },
      { ...env, WARREN_TLS_CERT_FILE: `/etc/${SECRET}.pem` },
      { ...env, WARREN_BOOTSTRAP_TOKEN_SHA256: SECRET },
      { ...env, WARREN_TRUSTED_PROXY: SECRET },
    ]
    for (const e of bad) {
      let message = ""
      try {
        loadConfig(e)
      } catch (err) {
        message = (err as Error).message
      }
      expect(message).not.toBe("")
      expect(message).not.toContain(SECRET)
    }
  })
})

describe("transport rules", () => {
  test("loopback detection", () => {
    for (const h of ["127.0.0.1", "127.9.8.7", "localhost", "LOCALHOST", "::1", "[::1]"]) {
      expect(isLoopback(h)).toBe(true)
    }
    for (const h of ["0.0.0.0", "::", "10.0.0.1", "127.0.0.1.evil.example", "localhost.evil"]) {
      expect(isLoopback(h)).toBe(false)
    }
  })

  test("the server refuses a network address without TLS", () => {
    for (const host of ["0.0.0.0", "::", "192.168.1.10", "warren.internal"]) {
      expect(() => loadConfig({ ...env, WARREN_HTTP_HOST: host })).toThrow(/WARREN_HTTP_HOST/)
    }
    const tls = { WARREN_TLS_CERT_FILE: "/c.pem", WARREN_TLS_KEY_FILE: "/k.pem" }
    const c = loadConfig({ ...env, WARREN_HTTP_HOST: "0.0.0.0", ...tls })
    expect(c.http.tls).toEqual({ certFile: "/c.pem", keyFile: "/k.pem" })
  })

  test("half a TLS configuration is refused", () => {
    expect(() => loadConfig({ ...env, WARREN_TLS_CERT_FILE: "/c.pem" })).toThrow(/set both/)
    expect(() => loadConfig({ ...env, WARREN_TLS_KEY_FILE: "/k.pem" })).toThrow(/set both/)
  })

  test("a trusted proxy is only accepted on a loopback listener", () => {
    const tls = { WARREN_TLS_CERT_FILE: "/c.pem", WARREN_TLS_KEY_FILE: "/k.pem" }
    expect(() =>
      loadConfig({ ...env, WARREN_HTTP_HOST: "0.0.0.0", ...tls, WARREN_TRUSTED_PROXY: "true" }),
    ).toThrow(/WARREN_TRUSTED_PROXY/)
    expect(loadConfig({ ...env, WARREN_TRUSTED_PROXY: "true" }).http.trustedProxy).toBe(true)
    expect(() => loadConfig({ ...env, WARREN_TRUSTED_PROXY: "1" })).toThrow()
  })

  test("clients refuse to send a token unencrypted across a network", () => {
    for (const ok of [
      "https://warren.example/",
      "wss://warren.example/v1/worker/connect",
      "http://127.0.0.1:7500",
      "ws://localhost:7500/v1/worker/connect",
      "http://[::1]:7500",
    ]) {
      expect(() => assertTokenSafeUrl(ok)).not.toThrow()
    }
    for (const bad of [
      "http://warren.example/",
      "ws://10.0.0.5:7500/v1/worker/connect",
      "http://127.0.0.1.evil.example/",
      "http://localhost.evil.example/",
      "ftp://127.0.0.1/",
      "https://user:pw@warren.example/",
    ]) {
      expect(() => assertTokenSafeUrl(bad)).toThrow()
    }
  })

  test("the refusal does not repeat credentials from the URL", () => {
    let message = ""
    try {
      assertTokenSafeUrl(`https://user:${SECRET}@warren.example/`)
    } catch (err) {
      message = (err as Error).message
    }
    expect(message).not.toContain(SECRET)
  })

  test("a worker cannot be built for an unencrypted remote URL", () => {
    const make = (url: string) => new Worker({ url, token: generateToken(), handlers: {} })
    expect(() => make("ws://warren.example/v1/worker/connect")).toThrow(/TLS/)
    expect(() => make("wss://warren.example/v1/worker/connect")).not.toThrow()
  })

  test("a worker does not show its token when printed", () => {
    const token = generateToken()
    const w = new Worker({ url: "ws://127.0.0.1:1/v1/worker/connect", token, handlers: {} })
    expect(Bun.inspect(w, { depth: 10 })).not.toContain(token)
    expect(JSON.stringify(w)).not.toContain(token)
  })
})

describe("tokens", () => {
  test("carry 256 bits from the system generator and do not repeat", () => {
    const seen = new Set<string>()
    for (let i = 0; i < 5000; i++) {
      const t = generateToken()
      expect(t).toMatch(/^wrn_[A-Za-z0-9_-]{43}$/)
      seen.add(t)
    }
    expect(seen.size).toBe(5000)
  })

  test("the stored form does not contain the token", () => {
    const t = generateToken()
    const h = hashToken(t)
    expect(h).toMatch(/^[0-9a-f]{64}$/)
    expect(h).not.toContain(t.slice(4, 12))
    expect(hashToken(t)).toBe(h)
    expect(hashToken(`${t}x`)).not.toBe(h)
  })
})

describe("failed-authentication limiter", () => {
  function make(o = {}) {
    let now = 1_000_000
    const limiter = new FailedAuthLimiter({
      maxFailures: 3,
      windowMs: 1000,
      blockMs: 5000,
      now: () => now,
      ...o,
    })
    return { limiter, tick: (ms: number) => (now += ms) }
  }

  test("blocks an address at the limit and tells it how long to wait", () => {
    const { limiter } = make()
    limiter.fail("a")
    limiter.fail("a")
    expect(limiter.blockedSeconds("a")).toBe(0)
    limiter.fail("a")
    expect(limiter.blockedSeconds("a")).toBe(5)
  })

  test("addresses are counted apart", () => {
    const { limiter } = make()
    for (let i = 0; i < 3; i++) limiter.fail("a")
    expect(limiter.blockedSeconds("a")).toBeGreaterThan(0)
    expect(limiter.blockedSeconds("b")).toBe(0)
  })

  test("failures spread over more than a window do not add up", () => {
    const { limiter, tick } = make()
    limiter.fail("a")
    limiter.fail("a")
    tick(1001)
    limiter.fail("a")
    limiter.fail("a")
    expect(limiter.blockedSeconds("a")).toBe(0)
  })

  test("the block ends by itself and is not extended by attempts made during it", () => {
    const { limiter, tick } = make()
    for (let i = 0; i < 3; i++) limiter.fail("a")
    tick(4000)
    for (let i = 0; i < 50; i++) limiter.fail("a")
    expect(limiter.blockedSeconds("a")).toBe(1)
    tick(1001)
    expect(limiter.blockedSeconds("a")).toBe(0)
  })

  test("the guessing rate is bounded over a long attack", () => {
    const { limiter, tick } = make()
    let examined = 0
    // One attempt every 10 ms for ten minutes.
    for (let t = 0; t < 600_000; t += 10) {
      if (limiter.blockedSeconds("a") === 0) {
        examined++
        limiter.fail("a")
      }
      tick(10)
    }
    // 3 guesses, then 5 s of refusal: at most 3 per 5 s.
    expect(examined).toBeLessThanOrEqual((600_000 / 5000) * 3 + 3)
  })

  test("memory stays bounded when every attempt comes from a new address", () => {
    const { limiter } = make({ maxEntries: 100 })
    for (let i = 0; i < 10_000; i++) limiter.fail(`addr-${i}`)
    expect(limiter.size).toBeLessThanOrEqual(100)
  })
})
