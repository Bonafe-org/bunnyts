/** Credential handling that needs no database: masking, throttling, transport rules. */
import { describe, expect, test } from "bun:test"
import { executionAllows, generateToken, hashToken } from "../src/auth.ts"
import { isLoopback, loadConfig } from "../src/config.ts"
import { createCors } from "../src/http/cors.ts"
import { FailedAuthLimiter, RateLimiter } from "../src/http/throttle.ts"
import { Redacted, reveal } from "../src/redacted.ts"
import { containsSecret, findSecret, scrub, scrubDeep } from "../src/secrets.ts"
import { SAMPLE_SECRETS } from "./helpers.ts"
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

  test("a remote database must be verified, not merely encrypted", () => {
    const remote = (query: string) => ({
      ...env,
      WARREN_DATABASE_URL: `postgres://warren:${SECRET}@db.internal:5432/warren${query}`,
    })
    for (const q of ["", "?sslmode=disable", "?sslmode=prefer", "?sslmode=require"]) {
      expect(() => loadConfig(remote(q))).toThrow(/WARREN_DATABASE_URL/)
    }
    expect(() => loadConfig(remote("?sslmode=verify-full"))).not.toThrow()
    expect(() => loadConfig(remote("?sslmode=verify-ca"))).not.toThrow()
    const c = loadConfig({ ...remote(""), WARREN_DATABASE_CA_FILE: "/ca.pem" })
    expect(c.databaseCaFile).toBe("/ca.pem")
    // Loopback needs nothing.
    expect(loadConfig(env).databaseCaFile).toBeUndefined()
  })

  test("a remote NATS must use TLS", () => {
    for (const url of ["nats://nats.internal:4222", "nats.internal:4222", "nats://10.0.0.7"]) {
      expect(() => loadConfig({ ...env, WARREN_NATS_URL: url })).toThrow(/WARREN_NATS_URL/)
      expect(
        loadConfig({ ...env, WARREN_NATS_URL: url, WARREN_NATS_TLS: "true" }).nats.tls,
      ).toEqual({
        caFile: undefined,
      })
    }
    const withCa = loadConfig({
      ...env,
      WARREN_NATS_URL: "nats://nats.internal:4222",
      WARREN_NATS_CA_FILE: "/ca.pem",
    })
    expect(withCa.nats.tls).toEqual({ caFile: "/ca.pem" })
    expect(loadConfig(env).nats.tls).toBeUndefined()
  })

  test("clients refuse to send a token unencrypted across a network", () => {
    for (const ok of [
      "https://warren.example/",
      "wss://warren.example/v1/worker/connect",
      "http://127.0.0.1:2999",
      "ws://localhost:2999/v1/worker/connect",
      "http://[::1]:2999",
    ]) {
      expect(() => assertTokenSafeUrl(ok)).not.toThrow()
    }
    for (const bad of [
      "http://warren.example/",
      "ws://10.0.0.5:2999/v1/worker/connect",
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

describe("cross-origin access", () => {
  const DOCS = "https://docs.example"
  const ask = (origin: string | null, init: RequestInit = {}) =>
    new Request("http://127.0.0.1:2999/v1/projects", {
      ...init,
      headers: { ...(origin !== null && { origin }), ...(init.headers as Record<string, string>) },
    })
  const preflightFrom = (origin: string, extra: Record<string, string> = {}) =>
    ask(origin, {
      method: "OPTIONS",
      headers: { "access-control-request-method": "POST", ...extra },
    })

  test("no origin is allowed unless it is listed", () => {
    expect(loadConfig(env).http.corsOrigins).toEqual([])
    const cors = createCors([])
    const res = cors.apply(ask(DOCS), new Response("{}"))
    expect([...res.headers.keys()].filter((k) => k.startsWith("access-control"))).toEqual([])
    expect(res.headers.get("vary")).toBeNull()
    expect(cors.preflight(preflightFrom(DOCS))).toBeNull()
  })

  test("every origin, a path, another case or plain http off this machine does not start", () => {
    for (const bad of [
      "*",
      "null",
      "docs.example",
      "https://docs.example/",
      "https://docs.example/panel",
      "https://DOCS.example",
      "https://*.example",
      "http://docs.example",
      "http://192.168.1.10:2998",
      `https://user:${SECRET}@docs.example`,
    ]) {
      let message = ""
      try {
        loadConfig({ ...env, WARREN_CORS_ORIGINS: `http://127.0.0.1:2998,${bad}` })
      } catch (err) {
        message = (err as Error).message
      }
      expect(message).toContain("WARREN_CORS_ORIGINS: entry 2")
      expect(message).not.toContain(SECRET)
    }
    const many = Array.from({ length: 17 }, (_, i) => `https://p${i}.example`).join(",")
    expect(() => loadConfig({ ...env, WARREN_CORS_ORIGINS: many })).toThrow(/at most 16/)
  })

  test("listed origins are read as written, loopback http included", () => {
    const c = loadConfig({
      ...env,
      WARREN_CORS_ORIGINS: " https://docs.example , http://127.0.0.1:2998,http://localhost:3001,",
    })
    expect(c.http.corsOrigins).toEqual([
      "https://docs.example",
      "http://127.0.0.1:2998",
      "http://localhost:3001",
    ])
  })

  test("only the listed origin that asked is named, never a wildcard or credentials", () => {
    const cors = createCors([DOCS, "http://127.0.0.1:2998"])
    const ok = cors.apply(ask(DOCS), new Response("{}"))
    expect(ok.headers.get("access-control-allow-origin")).toBe(DOCS)
    expect(ok.headers.get("access-control-allow-credentials")).toBeNull()
    expect(ok.headers.get("vary")).toBe("Origin")

    for (const other of ["https://evil.example", "https://docs.example.evil.example", "null"]) {
      const res = cors.apply(ask(other), new Response("{}"))
      expect(res.headers.get("access-control-allow-origin")).toBeNull()
      // A cache must not hand the listed origin's answer to this one, or the reverse.
      expect(res.headers.get("vary")).toBe("Origin")
      expect(cors.preflight(preflightFrom(other))).toBeNull()
    }
    expect(
      cors.apply(ask(null), new Response("{}")).headers.has("access-control-allow-origin"),
    ).toBe(false)
  })

  test("a preflight is answered the same for every path and offers no more than the API uses", () => {
    const cors = createCors([DOCS])
    const res = cors.preflight(preflightFrom(DOCS))!
    expect(res.status).toBe(204)
    expect(res.headers.get("access-control-allow-origin")).toBe(DOCS)
    expect(res.headers.get("access-control-allow-methods")).toBe("GET, POST, PUT")
    expect(res.headers.get("access-control-allow-headers")).toBe(
      "authorization, content-type, x-correlation-id",
    )
    expect(res.headers.get("access-control-allow-private-network")).toBeNull()
    const local = cors.preflight(
      preflightFrom(DOCS, { "access-control-request-private-network": "true" }),
    )!
    expect(local.headers.get("access-control-allow-private-network")).toBe("true")
    // An OPTIONS request that is not a preflight goes to the API like any other.
    expect(cors.preflight(ask(DOCS, { method: "OPTIONS" }))).toBeNull()
    expect(cors.preflight(ask(DOCS))).toBeNull()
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

describe("request rate limiter", () => {
  function make(o = {}) {
    let now = 5_000_000
    const limiter = new RateLimiter({ perMinute: 5, now: () => now, ...o })
    return { limiter, tick: (ms: number) => (now += ms) }
  }

  test("allows the limit, refuses the rest of the minute, then starts again", () => {
    const { limiter, tick } = make()
    for (let i = 0; i < 5; i++) expect(limiter.take("a").allowed).toBe(true)
    const first = limiter.take("a")
    expect(first).toEqual({ allowed: false, retryAfterSeconds: 60, firstRefusal: true })
    tick(30_000)
    expect(limiter.take("a")).toEqual({
      allowed: false,
      retryAfterSeconds: 30,
      firstRefusal: false,
    })
    expect(limiter.take("b").allowed).toBe(true)
    tick(30_001)
    expect(limiter.take("a").allowed).toBe(true)
  })

  test("memory stays bounded", () => {
    const { limiter } = make({ maxEntries: 50 })
    for (let i = 0; i < 5000; i++) limiter.take(`addr-${i}`)
    expect(limiter.size).toBeLessThanOrEqual(50)
  })
})

describe("credential shapes", () => {
  test("every known shape is found and masked", () => {
    for (const [label, secret] of Object.entries(SAMPLE_SECRETS)) {
      expect(containsSecret(`before ${secret} after`)).toBe(true)
      const masked = scrub(`${label}: ${secret}.`)
      expect(masked).not.toContain(secret)
      expect(masked).toContain("<redacted>")
    }
  })

  test("ordinary text is left alone", () => {
    const plain = [
      "build 4f2a9c1 passed in 31 s",
      "https://example.com/path?x=1",
      "postgres://db.internal:5432/warren",
      "see sk-learn and the gh_pages branch",
      "0198f3a2-7b1c-7d4e-9a10-3c5e7f9b1d2f",
      "-----BEGIN CERTIFICATE-----",
      "user@example.com: done",
    ]
    for (const text of plain) {
      expect(containsSecret(text)).toBe(false)
      expect(scrub(text)).toBe(text)
    }
  })

  test("the location is reported, never the value", () => {
    const secret = SAMPLE_SECRETS.github
    expect(findSecret({ a: [{ ok: 1 }, { deep: `x ${secret}` }] })).toBe("a[1].deep")
    expect(findSecret({ [secret]: 1 })).toBe("(key 1)")
    expect(findSecret({ env: { [secret]: "x" } })).toBe("env.(key 1)")
    expect(findSecret({ a: 1, b: [true, null, "fine"] })).toBeNull()
  })

  test("deep masking covers keys, values and arrays, and leaves the input alone", () => {
    const secret = SAMPLE_SECRETS.aws
    const input = { out: [`key=${secret}`, 7], [secret]: { n: 1 }, fine: "text" }
    const masked = scrubDeep(input)
    expect(JSON.stringify(masked)).not.toContain(secret)
    expect(masked.fine).toBe("text")
    expect(JSON.stringify(input)).toContain(secret)
  })
})

describe("execution credential scope", () => {
  const scope = { leaseId: "l", projectId: "p1" }
  const allows = (method: string, path: string) => executionAllows(method, path, scope)

  test("only what an execution needs, in its own project", () => {
    for (const path of [
      "/v1/projects/p1/usage",
      "/v1/projects/p1/reservations",
      "/v1/projects/p1/reservations/r1/settle",
      "/v1/projects/p1/reservations/r1/release",
      "/v1/governor/providers/acme/admissions",
      "/v1/governor/providers/acme/admissions/a1",
    ]) {
      expect(allows("POST", path)).toBe(true)
    }
  })

  test("the repository index is closed to it unless the operator opens it", () => {
    const reads = [
      "/v1/projects/p1/repositories",
      "/v1/projects/p1/repositories/r1",
      "/v1/projects/p1/repositories/r1/symbols",
      "/v1/projects/p1/repositories/r1/impact",
    ]
    for (const path of reads) {
      expect(allows("GET", path)).toBe(false)
      expect(executionAllows("GET", path, scope, { repositoryRead: true })).toBe(true)
    }
    // Opening it adds reads of the index in the lease's own project, and nothing else.
    const open = (method: string, path: string) =>
      executionAllows(method, path, scope, { repositoryRead: true })
    expect(open("GET", "/v1/projects/p2/repositories/r1/symbols")).toBe(false)
    expect(open("GET", "/v1/projects/p1/tasks")).toBe(false)
    expect(open("GET", "/v1/projects/p1")).toBe(false)
    expect(open("GET", "/v1/projects/p1/repositories/r1/snapshots/s1/batch")).toBe(false)
    expect(open("POST", "/v1/projects/p1/repositories")).toBe(false)
    expect(open("POST", "/v1/projects/p1/repositories/r1/snapshots")).toBe(false)
    expect(open("POST", "/v1/projects/p1/repositories/r1/snapshots/s1/batch")).toBe(false)
    expect(open("DELETE", "/v1/projects/p1/repositories/r1")).toBe(false)
    expect(open("GET", "/v2/projects/p1/repositories")).toBe(false)
  })

  test("proposing tasks is closed to it unless the operator names kinds", () => {
    const calls: [string, string][] = [
      ["POST", "/v1/projects/p1/tasks"],
      ["GET", "/v1/projects/p1/tasks/t1"],
      ["POST", "/v1/projects/p1/tasks/t1/cancel"],
    ]
    const open = (method: string, path: string) =>
      executionAllows(method, path, scope, { proposeTasks: true })
    for (const [method, path] of calls) {
      expect(allows(method, path)).toBe(false)
      expect(open(method, path)).toBe(true)
      expect(open(method, path.replace("p1", "p2"))).toBe(false)
    }
    // Never a decision on a task, its own or another.
    for (const path of ["approve", "reject", "", "cancel/x"]) {
      expect(open("POST", `/v1/projects/p1/tasks/t1/${path}`)).toBe(false)
    }
    expect(open("GET", "/v1/projects/p1/tasks")).toBe(false)
    expect(open("GET", "/v1/projects/p1/events")).toBe(false)
    expect(open("POST", "/v1/projects/p1/events")).toBe(false)
  })

  test("everything else is refused", () => {
    const refused: [string, string][] = [
      ["POST", "/v1/projects/p2/usage"],
      ["POST", "/v1/projects/p2/reservations"],
      ["GET", "/v1/projects/p1/usage"],
      ["GET", "/v1/projects/p1"],
      ["GET", "/v1/projects/p1/events"],
      ["POST", "/v1/projects/p1/events"],
      ["POST", "/v1/projects/p1/tasks"],
      ["POST", "/v1/projects/p1/tasks/t1/cancel"],
      ["PUT", "/v1/projects/p1/members/a1"],
      ["PUT", "/v1/projects/p1/budgets/b1"],
      ["POST", "/v1/projects/p1/knowledge"],
      ["GET", "/v1/projects/p1/repositories"],
      ["POST", "/v1/projects/p1/repositories"],
      ["GET", "/v1/projects/p1/repositories/r1"],
      ["GET", "/v1/projects/p1/repositories/r1/files"],
      ["GET", "/v1/projects/p1/repositories/r1/symbols"],
      ["POST", "/v1/projects/p1/repositories/r1/snapshots"],
      ["POST", "/v1/projects/p1/repositories/r1/snapshots/s1/batch"],
      ["POST", "/v1/projects/p1/repositories/r1/snapshots/s1/complete"],
      ["POST", "/v1/projects/p1/reservations/r1/other"],
      ["POST", "/v1/projects/p1/reservations/r1"],
      ["POST", "/v1/projects/p1/usage/extra"],
      ["POST", "/v1/projects"],
      ["POST", "/v1/actors"],
      ["POST", "/v1/actors/a1/tokens"],
      ["POST", "/v1/actors/a1/disable"],
      ["PUT", "/v1/governor/providers/acme"],
      ["PUT", "/v1/governor/providers/acme/limits/m"],
      ["GET", "/v1/governor/providers"],
      ["PUT", "/v1/governor/catalogs/1"],
      ["POST", "/v2/projects/p1/usage"],
      ["POST", "/v1/projects/p1/usage/../../actors"],
    ]
    for (const [method, path] of refused) expect(allows(method, path)).toBe(false)
  })
})
