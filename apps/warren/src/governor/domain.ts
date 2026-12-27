import { z } from "zod"

const tokens = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const name = z.string().min(1).max(200)

export const ProviderId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,62}$/)

/**
 * One model invocation, as reported to the ledger.
 *
 * Token fields never overlap: `inputTokens` is input that was neither read from nor
 * written to a cache. Providers count this differently, so whoever reports must map the
 * provider's numbers, and should attach the untouched provider object as `providerUsage`.
 */
export const UsageInput = z.strictObject({
  /** Idempotency key for this invocation. Reuse it when retrying the report. */
  id: z.uuid(),
  provider: ProviderId,
  model: name,
  account: name.optional(),
  /** Defaults to the caller. A service may report on behalf of an agent. */
  agentId: z.uuid().optional(),
  runtime: name.optional(),
  taskId: z.uuid().optional(),
  executionId: name.optional(),
  /** The provider's own request id, when it gives one. */
  requestId: name.optional(),
  occurredAt: z.iso.datetime({ offset: true }).optional(),
  status: z.enum(["succeeded", "failed", "cancelled"]).default("succeeded"),
  attempt: z.number().int().min(1).default(1),
  /** The usage record of the invocation this one retried. */
  retryOf: z.uuid().optional(),
  inputTokens: tokens,
  outputTokens: tokens,
  cacheReadTokens: tokens.default(0),
  cacheWriteTokens: tokens.default(0),
  /** Omit when the provider does not expose it. */
  reasoningTokens: tokens.optional(),
  /** `estimated`: counted locally. `provider_reported`: from the provider's response. */
  source: z.enum(["estimated", "provider_reported"]),
  providerUsage: z.record(z.string(), z.unknown()).optional(),
})
export type UsageInput = z.infer<typeof UsageInput>

const micros = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)

export const Price = z.strictObject({
  provider: ProviderId,
  model: name,
  /** Millionths of the currency unit per million tokens: 3 USD per MTok is 3000000. */
  inputMicrosPerMTok: micros,
  outputMicrosPerMTok: micros,
  /** Omit when the provider has no such price; those tokens are then unpriced. */
  cacheReadMicrosPerMTok: micros.optional(),
  cacheWriteMicrosPerMTok: micros.optional(),
})
export type Price = z.infer<typeof Price>

export const CatalogInput = z.strictObject({
  effectiveFrom: z.iso.datetime({ offset: true }),
  currency: z.string().regex(/^[A-Z]{3}$/),
  /** Where the prices came from: a URL and the date they were read. */
  sourceNote: z.string().min(1).max(1000),
  prices: z.array(Price).min(1).max(500),
})
export type CatalogInput = z.infer<typeof CatalogInput>

export interface TokenCounts {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
}

export interface PriceRow {
  readonly inputMicrosPerMTok: bigint
  readonly outputMicrosPerMTok: bigint
  readonly cacheReadMicrosPerMTok: bigint | null
  readonly cacheWriteMicrosPerMTok: bigint | null
}

const MTOK = 1_000_000n

/**
 * Estimated cost in millionths of the currency unit, rounded half up, or null when it
 * cannot be computed: cache tokens were used but the catalog has no price for them.
 * A partial figure would look like a total, so there is none.
 *
 * Reasoning tokens are not priced separately here; providers that bill them include them
 * in output tokens. This is an estimate from list prices, not a bill.
 */
export function estimateCostMicros(u: TokenCounts, p: PriceRow): bigint | null {
  if (u.cacheReadTokens > 0 && p.cacheReadMicrosPerMTok === null) return null
  if (u.cacheWriteTokens > 0 && p.cacheWriteMicrosPerMTok === null) return null
  const total =
    BigInt(u.inputTokens) * p.inputMicrosPerMTok +
    BigInt(u.outputTokens) * p.outputMicrosPerMTok +
    BigInt(u.cacheReadTokens) * (p.cacheReadMicrosPerMTok ?? 0n) +
    BigInt(u.cacheWriteTokens) * (p.cacheWriteMicrosPerMTok ?? 0n)
  return (total + MTOK / 2n) / MTOK
}
