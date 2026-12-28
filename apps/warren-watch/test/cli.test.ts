import { describe, expect, test } from "bun:test"
import { WarrenClient } from "../src/client.ts"
import { parseArgs } from "../src/main.tsx"
import { Redacted } from "bunny-warren/worker"

const PROJECT = "0198f3a2-7b1c-7d4e-9a10-3c5e7f9b1d2f"

describe("arguments", () => {
  test("defaults, options and environment", () => {
    expect(parseArgs(["--project", PROJECT, "--emoji"], {})).toEqual({
      url: "http://127.0.0.1:7500",
      projectId: PROJECT,
      intervalMs: 1000,
      plain: false,
      json: false,
      emoji: true,
      motion: true,
      inline: false,
    })
    expect(parseArgs(["--project", PROJECT, "--no-motion", "--inline"], {})).toMatchObject({
      motion: false,
      inline: true,
    })
    expect(parseArgs(["--project", PROJECT, "--no-emoji"], { WT_SESSION: "x" }).emoji).toBe(false)
    const a = parseArgs(["--interval", "250", "--json"], {
      WARREN_URL: "https://warren.example",
      WARREN_PROJECT: PROJECT,
    })
    expect(a).toMatchObject({ url: "https://warren.example", intervalMs: 250, json: true })
  })

  test("a token on the command line is refused, and not repeated", () => {
    const secret = "wrn_should-not-be-here-000000000000000000000"
    for (const argv of [["--token", secret], [`--token=${secret}`]]) {
      let message = ""
      try {
        parseArgs([...argv, "--project", PROJECT], {})
      } catch (err) {
        message = (err as Error).message
      }
      expect(message).toContain("WARREN_TOKEN")
      expect(message).not.toContain(secret)
    }
  })

  test("bad input is refused", () => {
    expect(() => parseArgs([], {})).toThrow(/--project/)
    expect(() => parseArgs(["--project", "nope"], {})).toThrow(/--project/)
    expect(() => parseArgs(["--project", PROJECT, "--interval", "10"], {})).toThrow(/--interval/)
    expect(() => parseArgs(["--project", PROJECT, "--wat"], {})).toThrow(/unknown option/)
    expect(() => parseArgs(["--project"], {})).toThrow(/needs a value/)
  })
})

describe("client", () => {
  const token = Redacted.make("wrn_test-token-000000000000000000000000000000")

  test("refuses to send the token unencrypted across a network", () => {
    expect(() => new WarrenClient({ baseUrl: "http://warren.example", token })).toThrow(/TLS/)
    expect(() => new WarrenClient({ baseUrl: "https://warren.example", token })).not.toThrow()
    expect(() => new WarrenClient({ baseUrl: "http://127.0.0.1:7500", token })).not.toThrow()
  })

  test("does not show its token when printed", () => {
    const c = new WarrenClient({ baseUrl: "http://127.0.0.1:7500", token })
    expect(Bun.inspect(c, { depth: 10 })).not.toContain("wrn_test")
    expect(JSON.stringify(c)).not.toContain("wrn_test")
  })
})
