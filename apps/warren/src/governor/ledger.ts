/**
 * Usage ledger: what was consumed, by whom, for what. It records and estimates. It does
 * not bill, and nothing here is a confirmed charge.
 */
import type { SQL } from "bun"
import type { Actor } from "../domain/actor.ts"
import { buildEnvelope } from "../domain/envelope.ts"
import { WarrenError } from "../errors.ts"
import { appendEvent } from "../events/publish.ts"
import { type CatalogInput, estimateCostMicros, type PriceRow, type UsageInput } from "./domain.ts"
import { queueUsage } from "./federation.ts"

type Row = Record<string, unknown>

const big = (v: unknown): bigint | null =>
  v === null || v === undefined ? null : BigInt(v as string)
const num = (v: unknown): number => Number(v)
const iso = (v: unknown): string => new Date(v as string | Date).toISOString()

export interface UsageRecord {
  readonly id: string
  readonly projectId: string
  readonly provider: string
  readonly model: string
  readonly agentId: string
  readonly taskId: string | null
  readonly occurredAt: string
  readonly status: string
  readonly source: "estimated" | "provider_reported"
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  readonly reasoningTokens: number | null
  /** Estimate from list prices, as a decimal string of millionths. Null: no price known. */
  readonly estimatedCostMicros: string | null
  readonly currency: string | null
  readonly catalogVersion: number | null
}

function toRecord(r: Row): UsageRecord {
  return {
    id: String(r["id"]),
    projectId: String(r["project_id"]),
    provider: String(r["provider_id"]),
    model: String(r["model_id"]),
    agentId: String(r["agent_id"]),
    taskId: (r["task_id"] as string | null) ?? null,
    occurredAt: iso(r["occurred_at"]),
    status: String(r["status"]),
    source: r["source"] as UsageRecord["source"],
    inputTokens: num(r["input_tokens"]),
    outputTokens: num(r["output_tokens"]),
    cacheReadTokens: num(r["cache_read_tokens"]),
    cacheWriteTokens: num(r["cache_write_tokens"]),
    reasoningTokens: r["reasoning_tokens"] === null ? null : num(r["reasoning_tokens"]),
    estimatedCostMicros:
      r["estimated_cost_micros"] === null ? null : String(r["estimated_cost_micros"]),
    currency: (r["currency"] as string | null) ?? null,
    catalogVersion: r["catalog_version"] === null ? null : num(r["catalog_version"]),
  }
}

/** The price in force for a model at a moment: newest catalog effective by then. */
async function priceAt(
  tx: SQL,
  provider: string,
  model: string,
  at: string,
): Promise<{ version: number; currency: string; price: PriceRow } | null> {
  const rows = (await tx`
    SELECT c.version, c.currency, p.*
    FROM price_catalog c
    JOIN model_price p ON p.catalog_version = c.version
    WHERE p.provider_id = ${provider} AND p.model_id = ${model} AND c.effective_from <= ${at}
    ORDER BY c.effective_from DESC, c.version DESC
    LIMIT 1`) as Row[]
  const r = rows[0]
  if (r === undefined) return null
  return {
    version: num(r["version"]),
    currency: String(r["currency"]),
    price: {
      inputMicrosPerMTok: big(r["input_micros_per_mtok"])!,
      outputMicrosPerMTok: big(r["output_micros_per_mtok"])!,
      cacheReadMicrosPerMTok: big(r["cache_read_micros_per_mtok"]),
      cacheWriteMicrosPerMTok: big(r["cache_write_micros_per_mtok"]),
    },
  }
}

export interface Recorded {
  readonly record: UsageRecord
  /** `created`: new. `duplicate`: already known, nothing changed. `revised`: an estimate
   *  was replaced by the provider's own numbers. */
  readonly outcome: "created" | "duplicate" | "revised"
}

/**
 * Records one model invocation. Idempotent on `id`, and on the provider's request id.
 *
 * The one change allowed to an existing record: provider-reported numbers replace an
 * earlier local estimate for the same invocation. Both versions stay in the event log.
 */
export async function recordUsage(
  sql: SQL,
  projectId: string,
  actor: Actor,
  u: UsageInput,
  correlationId: string,
): Promise<Recorded> {
  const occurredAt = u.occurredAt ?? new Date().toISOString()
  const agentId = u.agentId ?? actor.id
  return sql.begin(async (tx) => {
    if (u.taskId !== undefined) {
      const t = await tx`SELECT 1 FROM task WHERE id = ${u.taskId} AND project_id = ${projectId}`
      if (t.length === 0) throw new WarrenError(422, "unknown_task", "task is not in this project")
    }
    if (agentId !== actor.id) {
      const m = await tx`
        SELECT 1 FROM membership WHERE project_id = ${projectId} AND actor_id = ${agentId}`
      if (m.length === 0)
        throw new WarrenError(422, "unknown_agent", "agent is not in this project")
    }
    if (u.reservationId !== undefined) {
      const r = (await tx`
        SELECT agent_id FROM reservation
        WHERE id = ${u.reservationId} AND project_id = ${projectId}`) as Row[]
      if (r[0] === undefined || r[0]["agent_id"] !== agentId) {
        throw new WarrenError(422, "unknown_reservation", "reservation is not this agent's")
      }
    }
    const priced = await priceAt(tx, u.provider, u.model, occurredAt)
    const cost = priced === null ? null : estimateCostMicros(u, priced.price)
    const costCols =
      priced !== null && cost !== null
        ? { version: priced.version, currency: priced.currency, micros: cost.toString() }
        : { version: null, currency: null, micros: null }

    const emit = (type: "recorded" | "revised", record: UsageRecord): Promise<unknown> =>
      appendEvent(
        tx,
        buildEnvelope(
          {
            type: `warren.usage.${type}`,
            schemaVersion: 1,
            payload: { ...record },
            context: { agentId, ...(u.taskId !== undefined && { taskId: u.taskId }) },
          },
          { projectId, actor, correlationId },
        ),
      )

    const inserted = (await tx`
      INSERT INTO usage_record
        (id, project_id, provider_id, model_id, account, agent_id, runtime, task_id,
         execution_id, request_id, occurred_at, status, attempt, retry_of,
         input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, reasoning_tokens,
         source, provider_usage, catalog_version, currency, estimated_cost_micros, recorded_by,
         reservation_id)
      VALUES
        (${u.id}, ${projectId}, ${u.provider}, ${u.model}, ${u.account ?? null}, ${agentId},
         ${u.runtime ?? null}, ${u.taskId ?? null}, ${u.executionId ?? null},
         ${u.requestId ?? null}, ${occurredAt}, ${u.status}, ${u.attempt}, ${u.retryOf ?? null},
         ${u.inputTokens}, ${u.outputTokens}, ${u.cacheReadTokens}, ${u.cacheWriteTokens},
         ${u.reasoningTokens ?? null}, ${u.source},
         ${u.providerUsage === undefined ? null : JSON.stringify(u.providerUsage)}::jsonb,
         ${costCols.version}, ${costCols.currency}, ${costCols.micros}, ${actor.id},
         ${u.reservationId ?? null})
      ON CONFLICT DO NOTHING
      RETURNING *`) as Row[]
    if (inserted[0] !== undefined) {
      const record = toRecord(inserted[0])
      await queueUsage(tx, projectId, record.id)
      await emit("recorded", record)
      return { record, outcome: "created" as const }
    }

    const existing = (await tx`
      SELECT * FROM usage_record
      WHERE id = ${u.id}
         OR (provider_id = ${u.provider} AND request_id = ${u.requestId ?? null})
      FOR UPDATE`) as Row[]
    const prior = existing[0]
    if (prior === undefined || existing.length > 1 || prior["project_id"] !== projectId) {
      throw new WarrenError(409, "usage_conflict", "usage id or request id is already in use")
    }
    const upgrade =
      prior["id"] === u.id && prior["source"] === "estimated" && u.source === "provider_reported"
    if (!upgrade) return { record: toRecord(prior), outcome: "duplicate" as const }

    const revised = (await tx`
      UPDATE usage_record SET
        source = 'provider_reported', status = ${u.status},
        input_tokens = ${u.inputTokens}, output_tokens = ${u.outputTokens},
        cache_read_tokens = ${u.cacheReadTokens}, cache_write_tokens = ${u.cacheWriteTokens},
        reasoning_tokens = ${u.reasoningTokens ?? null},
        request_id = coalesce(${u.requestId ?? null}, request_id),
        provider_usage = ${u.providerUsage === undefined ? null : JSON.stringify(u.providerUsage)}::jsonb,
        catalog_version = ${costCols.version}, currency = ${costCols.currency},
        estimated_cost_micros = ${costCols.micros}
      WHERE id = ${u.id}
      RETURNING *`) as Row[]
    const record = toRecord(revised[0]!)
    await queueUsage(tx, projectId, record.id)
    await emit("revised", record)
    return { record, outcome: "revised" as const }
  })
}

export const GROUPS = {
  model: "provider_id, model_id",
  agent: "agent_id",
  task: "task_id",
  provider: "provider_id",
  source: "source",
} as const
export type GroupBy = keyof typeof GROUPS

export interface UsageBucket {
  readonly key: Record<string, string | null>
  readonly requests: number
  readonly failedRequests: number
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  /** Null when no record in the bucket exposed reasoning tokens. */
  readonly reasoningTokens: number | null
  /** Sum of estimates per currency. Never a bill. */
  readonly estimatedCostMicros: Record<string, string>
  /** Records with no estimate: their cost is missing from the sums above. */
  readonly unpricedRequests: number
  /** Records whose numbers are local estimates, not provider-reported. */
  readonly estimatedUsageRequests: number
}

/** Usage of a project in `[from, to)`, grouped by one dimension. Dimensions stay separate. */
export async function summarize(
  sql: SQL,
  projectId: string,
  from: string,
  to: string,
  groupBy: GroupBy,
): Promise<UsageBucket[]> {
  const cols = GROUPS[groupBy]
  // `cols` comes from the fixed table above, never from the request.
  const rows = (await sql.unsafe(
    `SELECT ${cols}, currency,
            count(*)::int AS requests,
            count(*) FILTER (WHERE status = 'failed')::int AS failed,
            sum(input_tokens)::bigint AS input, sum(output_tokens)::bigint AS output,
            sum(cache_read_tokens)::bigint AS cache_read,
            sum(cache_write_tokens)::bigint AS cache_write,
            sum(reasoning_tokens)::bigint AS reasoning,
            sum(estimated_cost_micros)::bigint AS cost,
            count(*) FILTER (WHERE estimated_cost_micros IS NULL)::int AS unpriced,
            count(*) FILTER (WHERE source = 'estimated')::int AS estimated
     FROM usage_record
     WHERE project_id = $1 AND occurred_at >= $2 AND occurred_at < $3
     GROUP BY ${cols}, currency
     ORDER BY ${cols}`,
    [projectId, from, to],
  )) as Row[]

  const names = cols.split(", ")
  const buckets = new Map<string, UsageBucket & { estimatedCostMicros: Record<string, string> }>()
  for (const r of rows) {
    const key = Object.fromEntries(names.map((n) => [n, r[n] === null ? null : String(r[n])]))
    const id = JSON.stringify(key)
    const prev = buckets.get(id)
    const reasoning = r["reasoning"] === null ? null : num(r["reasoning"])
    const next = {
      key,
      requests: (prev?.requests ?? 0) + num(r["requests"]),
      failedRequests: (prev?.failedRequests ?? 0) + num(r["failed"]),
      inputTokens: (prev?.inputTokens ?? 0) + num(r["input"]),
      outputTokens: (prev?.outputTokens ?? 0) + num(r["output"]),
      cacheReadTokens: (prev?.cacheReadTokens ?? 0) + num(r["cache_read"]),
      cacheWriteTokens: (prev?.cacheWriteTokens ?? 0) + num(r["cache_write"]),
      reasoningTokens:
        reasoning === null
          ? (prev?.reasoningTokens ?? null)
          : (prev?.reasoningTokens ?? 0) + reasoning,
      estimatedCostMicros: { ...prev?.estimatedCostMicros },
      unpricedRequests: (prev?.unpricedRequests ?? 0) + num(r["unpriced"]),
      estimatedUsageRequests: (prev?.estimatedUsageRequests ?? 0) + num(r["estimated"]),
    }
    if (r["currency"] !== null) next.estimatedCostMicros[String(r["currency"])] = String(r["cost"])
    buckets.set(id, next)
  }
  return [...buckets.values()]
}

export async function putProvider(sql: SQL, id: string, name: string): Promise<void> {
  await sql`
    INSERT INTO provider (id, name) VALUES (${id}, ${name})
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`
}

export async function putModel(sql: SQL, provider: string, model: string): Promise<void> {
  const p = await sql`SELECT 1 FROM provider WHERE id = ${provider}`
  if (p.length === 0) throw new WarrenError(404, "not_found", "provider not found")
  await sql`INSERT INTO model (provider_id, id) VALUES (${provider}, ${model}) ON CONFLICT DO NOTHING`
}

export async function listRegistry(
  sql: SQL,
): Promise<{ id: string; name: string; models: string[] }[]> {
  const rows = (await sql`
    SELECT p.id, p.name,
           coalesce(array_agg(m.id ORDER BY m.id) FILTER (WHERE m.id IS NOT NULL), '{}') AS models
    FROM provider p LEFT JOIN model m ON m.provider_id = p.id
    GROUP BY p.id ORDER BY p.id`) as Row[]
  return rows.map((r) => ({
    id: String(r["id"]),
    name: String(r["name"]),
    models: r["models"] as string[],
  }))
}

/**
 * Stores a price catalog version. Versions are immutable: sending the same content again
 * is a no-op, different content under an existing version is refused. Existing usage
 * records keep the estimate and catalog version they were given.
 */
export async function putCatalog(
  sql: SQL,
  version: number,
  c: CatalogInput,
  actor: Actor,
): Promise<"created" | "unchanged"> {
  const canonical = JSON.stringify({
    ...c,
    effectiveFrom: new Date(c.effectiveFrom).toISOString(),
    prices: [...c.prices].sort((a, b) =>
      `${a.provider}/${a.model}`.localeCompare(`${b.provider}/${b.model}`),
    ),
  })
  const sha = new Bun.CryptoHasher("sha256").update(canonical).digest("hex")
  return sql.begin(async (tx) => {
    const created = await tx`
      INSERT INTO price_catalog (version, effective_from, currency, source_note, content_sha256, created_by)
      VALUES (${version}, ${c.effectiveFrom}, ${c.currency}, ${c.sourceNote}, ${sha}, ${actor.id})
      ON CONFLICT (version) DO NOTHING RETURNING version`
    if (created.length === 0) {
      const prior =
        (await tx`SELECT content_sha256 FROM price_catalog WHERE version = ${version}`) as Row[]
      if (prior[0]!["content_sha256"] !== sha) {
        throw new WarrenError(
          409,
          "catalog_immutable",
          "this catalog version exists with other content",
        )
      }
      return "unchanged"
    }
    for (const p of c.prices) {
      const known =
        await tx`SELECT 1 FROM model WHERE provider_id = ${p.provider} AND id = ${p.model}`
      if (known.length === 0) {
        throw new WarrenError(
          422,
          "unknown_model",
          `model ${p.provider}/${p.model} is not registered`,
        )
      }
      await tx`
        INSERT INTO model_price VALUES
          (${version}, ${p.provider}, ${p.model}, ${p.inputMicrosPerMTok}, ${p.outputMicrosPerMTok},
           ${p.cacheReadMicrosPerMTok ?? null}, ${p.cacheWriteMicrosPerMTok ?? null})`
    }
    return "created"
  })
}
