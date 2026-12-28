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
  /** The budget reservation this invocation spends from, if one was taken. */
  reservationId: z.uuid().optional(),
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

const limit = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)

export const BudgetInput = z
  .strictObject({
    scope: z.enum(["project", "agent", "task"]),
    /** The agent or task the budget applies to. Omit for `project`. */
    scopeRef: z.uuid().optional(),
    window: z.enum(["day", "week", "month", "total"]),
    metric: z.enum(["cost", "tokens"]),
    /** Required for `cost`. Limits are then in millionths of this currency. */
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    /** Crossing it is allowed and reported. */
    softLimit: limit.optional(),
    /** New reservations that would cross it are refused. */
    hardLimit: limit,
  })
  .refine((b) => (b.scope === "project") === (b.scopeRef === undefined), {
    message: "scopeRef is required for agent and task budgets only",
    path: ["scopeRef"],
  })
  .refine((b) => (b.metric === "cost") === (b.currency !== undefined), {
    message: "currency is required for cost budgets only",
    path: ["currency"],
  })
  .refine((b) => b.softLimit === undefined || b.softLimit <= b.hardLimit, {
    message: "softLimit cannot exceed hardLimit",
    path: ["softLimit"],
  })
export type BudgetInput = z.infer<typeof BudgetInput>

export const ReservationInput = z
  .strictObject({
    /** Idempotency key. Asking again with the same id returns the first answer. */
    id: z.uuid(),
    taskId: z.uuid().optional(),
    executionId: name.optional(),
    /** The most this execution may cost, not what it is expected to cost. */
    maxCostMicros: limit.optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    /** The most tokens (all dimensions added) this execution may use. */
    maxTokens: limit.optional(),
    /** How long the capacity stays set aside if never settled. */
    ttlSeconds: z.number().int().min(10).max(86_400).default(900),
  })
  .refine((r) => (r.maxCostMicros === undefined) === (r.currency === undefined), {
    message: "maxCostMicros and currency go together",
    path: ["currency"],
  })
  .refine((r) => r.maxCostMicros !== undefined || r.maxTokens !== undefined, {
    message: "state maxCostMicros, maxTokens or both",
    path: ["maxCostMicros"],
  })
export type ReservationInput = z.infer<typeof ReservationInput>

const perMinute = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER)

export const ProviderLimitInput = z
  .strictObject({
    requestsPerMinute: perMinute.optional(),
    inputTokensPerMinute: perMinute.optional(),
    outputTokensPerMinute: perMinute.optional(),
    maxConcurrent: z.number().int().min(1).max(100_000).optional(),
    /** `provider_documented`, `observed` from responses, or a `manual_estimate`. */
    confidence: z.enum(["provider_documented", "observed", "manual_estimate"]),
    sourceNote: z.string().min(1).max(500),
  })
  .refine(
    (l) =>
      l.requestsPerMinute !== undefined ||
      l.inputTokensPerMinute !== undefined ||
      l.outputTokensPerMinute !== undefined ||
      l.maxConcurrent !== undefined,
    { message: "state at least one limit", path: ["requestsPerMinute"] },
  )
export type ProviderLimitInput = z.infer<typeof ProviderLimitInput>

export const PRIORITIES = ["critical", "high", "normal", "low", "background"] as const
export type Priority = (typeof PRIORITIES)[number]

export const AdmissionInput = z.strictObject({
  /** Idempotency key for one model call. */
  id: z.uuid(),
  projectId: z.uuid(),
  model: name,
  priority: z.enum(PRIORITIES).default("normal"),
  /** Best guess of the call's size. Corrected by the real numbers when it finishes. */
  estimatedInputTokens: tokens.default(0),
  estimatedOutputTokens: tokens.default(0),
  /** After this long an unfinished call stops counting as in flight. */
  ttlSeconds: z.number().int().min(5).max(3600).default(300),
})
export type AdmissionInput = z.infer<typeof AdmissionInput>

export const AdmissionFinish = z.strictObject({
  outcome: z.enum(["ok", "rate_limited", "error"]),
  inputTokens: tokens.optional(),
  outputTokens: tokens.optional(),
  /** What the provider asked for (its Retry-After), when it said. */
  retryAfterMs: z.number().int().min(0).max(3_600_000).optional(),
})
export type AdmissionFinish = z.infer<typeof AdmissionFinish>
