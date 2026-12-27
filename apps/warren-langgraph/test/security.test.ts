import { describe, expect, test } from "bun:test"
import { langGraphHandler } from "../src/adapter.ts"

const limits = { maxTokens: 1, maxCostMicros: 1n, maxModelCalls: 1, maxSteps: 1, timeoutMs: 1 }

describe("adapter credentials", () => {
  const make = (baseUrl: string) =>
    langGraphHandler({
      graph: {} as never,
      warren: { baseUrl, token: "wrn_test-token-never-sent-anywhere" },
      limits: limits as never,
    })

  test("refuses to send its token unencrypted across a network", () => {
    expect(() => make("http://warren.example")).toThrow(/TLS/)
    expect(() => make("http://127.0.0.1.evil.example")).toThrow(/TLS/)
    expect(() => make("https://user:pw@warren.example")).toThrow(/credentials/)
  })

  test("accepts TLS and loopback", () => {
    expect(() => make("https://warren.example")).not.toThrow()
    expect(() => make("http://127.0.0.1:7500")).not.toThrow()
  })
})
