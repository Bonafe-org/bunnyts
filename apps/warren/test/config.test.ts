import { describe, expect, test } from "bun:test"
import { loadConfig } from "../src/config.ts"

const valid = {
  WARREN_DATABASE_URL: "postgres://u:p@127.0.0.1:5442/warren",
  WARREN_NATS_URL: "nats://127.0.0.1:4232",
  WARREN_NATS_USER: "warren",
  WARREN_NATS_PASSWORD: "s3cret-value",
}

describe("config", () => {
  test("applies defaults", () => {
    const c = loadConfig(valid)
    expect(c.http).toEqual({
      host: "127.0.0.1",
      port: 2999,
      tls: undefined,
      trustedProxy: false,
      ratePerMinute: 1200,
      executionRepositoryRead: false,
      executionProposeKinds: [],
      corsOrigins: [],
    })
    expect(c.nats.stream).toBe("WARREN_EVENTS")
    expect(c.bootstrapTokenSha256).toBeUndefined()
    expect(c.retention).toEqual({ eventDays: 30, auditDays: 30 })
  })

  test("GitHub identity is asked for unless turned off, and tokens go to https only", () => {
    expect(loadConfig(valid).github).toEqual({
      required: true,
      apiUrl: "https://api.github.com",
    })
    expect(loadConfig({ ...valid, WARREN_GITHUB_IDENTITY: "optional" }).github.required).toBe(false)
    expect(() => loadConfig({ ...valid, WARREN_GITHUB_IDENTITY: "off" })).toThrow()
    const enterprise = { ...valid, WARREN_GITHUB_API_URL: "https://github.example/api/v3" }
    expect(loadConfig(enterprise).github.apiUrl).toBe("https://github.example/api/v3")
    expect(
      loadConfig({ ...valid, WARREN_GITHUB_API_URL: "http://127.0.0.1:7512" }).github.apiUrl,
    ).toBe("http://127.0.0.1:7512")
    for (const bad of ["http://github.example", "not a url", ""]) {
      expect(() => loadConfig({ ...valid, WARREN_GITHUB_API_URL: bad })).toThrow(
        /WARREN_GITHUB_API_URL/,
      )
    }
  })

  test("an upstream node needs both its address and a token, and https off this machine", () => {
    expect(loadConfig(valid).upstream).toBeUndefined()
    const both = { WARREN_UPSTREAM_URL: "http://127.0.0.1:7501", WARREN_UPSTREAM_TOKEN: "wrn_x" }
    const c = loadConfig({ ...valid, ...both })
    expect(c.upstream?.url).toBe("http://127.0.0.1:7501")
    expect(JSON.stringify(c)).not.toContain("wrn_x")
    expect(() => loadConfig({ ...valid, WARREN_UPSTREAM_URL: both.WARREN_UPSTREAM_URL })).toThrow(
      /WARREN_UPSTREAM_TOKEN/,
    )
    expect(() =>
      loadConfig({ ...valid, ...both, WARREN_UPSTREAM_URL: "http://warren.example.com" }),
    ).toThrow(/https/)
    expect(
      loadConfig({ ...valid, ...both, WARREN_UPSTREAM_URL: "https://warren.example.com" }).upstream
        ?.url,
    ).toBe("https://warren.example.com")
  })

  test("the kinds an execution may propose are a list of task kinds", () => {
    const kinds = (v: string) =>
      loadConfig({ ...valid, WARREN_EXECUTION_PROPOSE_KINDS: v }).http.executionProposeKinds
    expect(kinds(" sandbox.exec, compute.scan ,")).toEqual(["sandbox.exec", "compute.scan"])
    expect(kinds("")).toEqual([])
    expect(() => kinds("*")).toThrow(/WARREN_EXECUTION_PROPOSE_KINDS/)
  })

  test("retention limits are whole days, and 0 means forever", () => {
    const c = loadConfig({
      ...valid,
      WARREN_EVENT_RETENTION_DAYS: "0",
      WARREN_AUDIT_RETENTION_DAYS: "365",
    })
    expect(c.retention).toEqual({ eventDays: 0, auditDays: 365 })
    expect(() => loadConfig({ ...valid, WARREN_EVENT_RETENTION_DAYS: "-1" })).toThrow(
      /WARREN_EVENT_RETENTION_DAYS/,
    )
    expect(() => loadConfig({ ...valid, WARREN_AUDIT_RETENTION_DAYS: "1.5" })).toThrow(
      /WARREN_AUDIT_RETENTION_DAYS/,
    )
  })

  test("fails closed when something required is missing", () => {
    const { WARREN_NATS_PASSWORD: _, ...rest } = valid
    expect(() => loadConfig(rest)).toThrow(/WARREN_NATS_PASSWORD/)
  })

  test("the error names variables but never echoes a value", () => {
    const bad = { ...valid, WARREN_DATABASE_URL: "mysql://u:hunter2@h/db", WARREN_HTTP_PORT: "0" }
    let message = ""
    try {
      loadConfig(bad)
    } catch (err) {
      message = (err as Error).message
    }
    expect(message).toContain("WARREN_DATABASE_URL")
    expect(message).toContain("WARREN_HTTP_PORT")
    expect(message).not.toContain("hunter2")
  })

  test("rejects a bootstrap hash that is not sha256 hex", () => {
    expect(() => loadConfig({ ...valid, WARREN_BOOTSTRAP_TOKEN_SHA256: "abc" })).toThrow()
  })
})
