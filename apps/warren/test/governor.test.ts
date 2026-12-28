import { describe, expect, test } from "bun:test"
import { estimateCostMicros, UsageInput } from "../src/governor/domain.ts"

const price = {
  inputMicrosPerMTok: 3_000_000n,
  outputMicrosPerMTok: 15_000_000n,
  cacheReadMicrosPerMTok: 300_000n,
  cacheWriteMicrosPerMTok: 3_750_000n,
}
const none = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }

describe("cost estimate", () => {
  test("prices each token dimension separately", () => {
    const u = { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 2000, cacheWriteTokens: 100 }
    // 3000 + 7500 + 600 + 375 micro-dollars
    expect(estimateCostMicros(u, price)).toBe(11_475n)
  })

  test("is exact for large counts, where floating point would drift", () => {
    const u = { ...none, inputTokens: 9_007_199_254_740_991 }
    expect(estimateCostMicros(u, price)).toBe(27_021_597_764_222_973n)
  })

  test("rounds half up to a millionth", () => {
    const tiny = { ...price, inputMicrosPerMTok: 1n }
    expect(estimateCostMicros({ ...none, inputTokens: 499_999 }, tiny)).toBe(0n)
    expect(estimateCostMicros({ ...none, inputTokens: 500_000 }, tiny)).toBe(1n)
  })

  test("gives no figure rather than a partial one when a needed price is missing", () => {
    const noCache = { ...price, cacheReadMicrosPerMTok: null, cacheWriteMicrosPerMTok: null }
    expect(estimateCostMicros({ ...none, inputTokens: 10, cacheReadTokens: 1 }, noCache)).toBeNull()
    expect(
      estimateCostMicros({ ...none, inputTokens: 10, cacheWriteTokens: 1 }, noCache),
    ).toBeNull()
    expect(estimateCostMicros({ ...none, inputTokens: 1_000_000 }, noCache)).toBe(3_000_000n)
  })

  test("zero usage costs zero", () => {
    expect(estimateCostMicros(none, price)).toBe(0n)
  })
})

describe("usage input", () => {
  const base = {
    id: "0190a8f0-0000-7000-8000-000000000001",
    provider: "anthropic",
    model: "some-model",
    inputTokens: 1,
    outputTokens: 1,
    source: "provider_reported",
  }
  test("requires an id and a source, defaults the rest", () => {
    const u = UsageInput.parse(base)
    expect(u).toMatchObject({
      status: "succeeded",
      attempt: 1,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    })
    expect(u.reasoningTokens).toBeUndefined()
    const { id: _, ...noId } = base
    expect(UsageInput.safeParse(noId).success).toBe(false)
    const { source: __, ...noSource } = base
    expect(UsageInput.safeParse(noSource).success).toBe(false)
  })
  test("rejects negative, fractional and unknown fields", () => {
    expect(UsageInput.safeParse({ ...base, inputTokens: -1 }).success).toBe(false)
    expect(UsageInput.safeParse({ ...base, outputTokens: 1.5 }).success).toBe(false)
    expect(UsageInput.safeParse({ ...base, cost: 5 }).success).toBe(false)
    expect(UsageInput.safeParse({ ...base, source: "billed" }).success).toBe(false)
  })
})
