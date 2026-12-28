/**
 * The identity audit trail against a real database.
 * Skipped unless WARREN_TEST_DATABASE_URL is set.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { generateToken, hashToken } from "../src/auth.ts"
import { ensureBootstrapAdmin } from "../src/bootstrap.ts"
import { createApp } from "../src/http/app.ts"
import { resetDatabase } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]
if (DB_URL === undefined) {
  console.warn("audit integration tests skipped: set WARREN_TEST_DATABASE_URL")
}

interface Rec {
  seq: string
  action: string
  by: string | null
  actorId: string
  detail: Record<string, unknown>
  correlationId: string | null
  recordedAt: string
}

describe.skipIf(DB_URL === undefined)("identity audit trail", () => {
  let sql: SQL
  let app: ReturnType<typeof createApp>
  let adminId: string
  const adminToken = generateToken()

  async function call(method: string, path: string, token: string, body?: unknown) {
    const res = await app(
      new Request(`http://warren.test${path}`, {
        method,
        headers: { authorization: `Bearer ${token}` },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
    )
    const text = await res.text()
    return { status: res.status, json: JSON.parse(text), text, headers: res.headers }
  }

  const name = (kind: string) => `${kind}-${Bun.randomUUIDv7().slice(-12)}`

  async function newActor(kind = "agent") {
    const r = await call("POST", "/v1/actors", adminToken, { kind, name: name(kind) })
    expect(r.status).toBe(201)
    return { id: r.json.actor.id as string, token: r.json.token as string, name: r.json.actor.name }
  }

  async function trail(actorId: string): Promise<Rec[]> {
    const r = await call("GET", `/v1/audit?actor=${actorId}`, adminToken)
    expect(r.status).toBe(200)
    return r.json.records
  }

  beforeAll(async () => {
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(adminToken))
    app = createApp({ sql })
    const rows = (await sql`SELECT id FROM actor WHERE name = 'bootstrap-admin'`) as {
      id: string
    }[]
    adminId = rows[0]!.id
  })
  afterAll(async () => {
    await sql.close()
  })

  test("the bootstrap administrator is recorded once, with nobody as its author", async () => {
    await ensureBootstrapAdmin(sql, hashToken(adminToken))
    const first = await trail(adminId)
    expect(first.map((r) => r.action)).toEqual(["actor.created"])
    expect(first[0]!.by).toBeNull()
    expect(first[0]!.detail).toMatchObject({ admin: true, source: "configuration" })

    // A second configured token is an issue, not a second creation.
    const second = generateToken()
    await ensureBootstrapAdmin(sql, hashToken(second))
    await ensureBootstrapAdmin(sql, hashToken(second))
    const after = await trail(adminId)
    expect(after.map((r) => r.action)).toEqual(["actor.created", "token.issued"])
    expect(after[1]!.by).toBeNull()
  })

  test("creating, re-credentialing and disabling an actor are each recorded with their author", async () => {
    const actor = await newActor()
    const own = await call("POST", `/v1/actors/${actor.id}/tokens`, actor.token, {
      expiresInSeconds: 3600,
    })
    expect(own.status).toBe(201)
    const rotated = await call("POST", `/v1/actors/${actor.id}/tokens`, adminToken, {
      revokeOthers: true,
    })
    expect(rotated.status).toBe(201)
    expect(rotated.json.revokedTokens).toBe(2)
    expect((await call("POST", `/v1/actors/${actor.id}/disable`, adminToken)).status).toBe(200)

    const records = await trail(actor.id)
    expect(records.map((r) => [r.action, r.by])).toEqual([
      ["actor.created", adminId],
      ["token.issued", actor.id],
      ["token.issued", adminId],
      ["tokens.revoked", adminId],
      ["actor.disabled", adminId],
    ])
    expect(records[0]!.detail).toMatchObject({ kind: "agent", name: actor.name })
    expect(records[1]!.detail["expiresAt"]).toBe(own.json.expiresAt)
    expect(records[2]!.detail["expiresAt"]).toBeNull()
    expect(records[3]!.detail).toMatchObject({ count: 2 })
    // The fingerprint tells tokens apart: three tokens, three fingerprints.
    const prints = records.slice(0, 3).map((r) => r.detail["tokenFingerprint"])
    expect(new Set(prints).size).toBe(3)
    expect(prints[0]).toBe(hashToken(actor.token).slice(0, 12))
    expect(records[3]!.detail["keptFingerprint"]).toBe(prints[2])
    for (const r of records) expect(r.correlationId).toMatch(/^[0-9a-f-]{36}$/)
  })

  test("a repeated disable adds nothing, and a refused change leaves no record", async () => {
    const actor = await newActor()
    const other = await newActor()
    await call("POST", `/v1/actors/${actor.id}/disable`, adminToken)
    await call("POST", `/v1/actors/${actor.id}/disable`, adminToken)
    expect((await trail(actor.id)).map((r) => r.action)).toEqual([
      "actor.created",
      "actor.disabled",
    ])

    // Refused: not an admin, a disabled target, a name already taken.
    expect((await call("POST", `/v1/actors/${other.id}/disable`, other.token)).status).toBe(403)
    expect((await call("POST", `/v1/actors/${actor.id}/tokens`, adminToken, {})).status).toBe(404)
    expect(
      (await call("POST", "/v1/actors", adminToken, { kind: "agent", name: other.name })).status,
    ).toBe(409)
    expect((await trail(other.id)).map((r) => r.action)).toEqual(["actor.created"])
    expect((await trail(actor.id)).length).toBe(2)
  })

  test("a change that fails after the record is written leaves neither", async () => {
    const actor = await newActor()
    const before = (await trail(actor.id)).length
    const hash = hashToken(generateToken())
    await expect(
      sql.begin(async (tx) => {
        await tx`INSERT INTO actor_token (token_sha256, actor_id) VALUES (${hash}, ${actor.id})`
        await tx`INSERT INTO identity_audit (action, by_actor_id, actor_id)
                 VALUES ('token.issued', ${adminId}, ${actor.id})`
        throw new Error("rolled back")
      }),
    ).rejects.toThrow("rolled back")
    expect((await trail(actor.id)).length).toBe(before)
    expect((await sql`SELECT 1 FROM actor_token WHERE token_sha256 = ${hash}`).length).toBe(0)
  })

  test("only an administrator reads the trail", async () => {
    const actor = await newActor()
    const refused = await call("GET", "/v1/audit", actor.token)
    expect(refused.status).toBe(403)
    expect(refused.text).not.toContain(adminId)
    const noToken = await app(new Request("http://warren.test/v1/audit"))
    expect(noToken.status).toBe(401)
  })

  test("the trail holds no token and no complete hash", async () => {
    const actor = await newActor()
    const issued = await call("POST", `/v1/actors/${actor.id}/tokens`, adminToken, {})
    const rows = (await sql`SELECT detail::text AS d FROM identity_audit`) as { d: string }[]
    const stored = rows.map((r) => r.d).join("\n")
    const read = (await call("GET", "/v1/audit?limit=500", adminToken)).text
    for (const token of [adminToken, actor.token, issued.json.token as string]) {
      for (const text of [stored, read]) {
        expect(text).not.toContain(token)
        expect(text).not.toContain(hashToken(token))
      }
    }
    expect(stored).not.toMatch(/wrn_/)
    expect(stored).not.toMatch(/[0-9a-f]{64}/)
  })

  test("records cannot be changed or removed", async () => {
    await newActor()
    await expect(sql`UPDATE identity_audit SET action = 'actor.disabled'`).rejects.toThrow(
      /append-only/,
    )
    await expect(sql`DELETE FROM identity_audit`).rejects.toThrow(/append-only/)
  })

  test("pages in order, filters by actor, and refuses a malformed query", async () => {
    const a = await newActor()
    const b = await newActor()
    const all = (await call("GET", "/v1/audit?limit=500", adminToken)).json.records as Rec[]
    const seqs = all.map((r) => BigInt(r.seq))
    expect(seqs).toEqual([...seqs].sort((x, y) => (x < y ? -1 : 1)))

    const page = await call("GET", "/v1/audit?limit=2", adminToken)
    expect(page.json.records.length).toBe(2)
    const next = await call("GET", `/v1/audit?limit=2&after=${page.json.next}`, adminToken)
    expect(next.json.records[0].seq).toBe(all[2]!.seq)
    const end = await call("GET", `/v1/audit?after=${all.at(-1)!.seq}`, adminToken)
    expect(end.json).toEqual({ records: [], next: all.at(-1)!.seq })

    expect((await trail(a.id)).every((r) => r.actorId === a.id)).toBe(true)
    expect((await trail(b.id)).length).toBe(1)

    for (const q of ["after=-1", "after=x", "limit=0", "limit=501", "limit=1.5", "actor=nope"]) {
      const r = await call("GET", `/v1/audit?${q}`, adminToken)
      expect(r.status).toBe(422)
      expect(r.json.error.code).toBe("invalid_query")
    }
    expect((await call("POST", "/v1/audit", adminToken, {})).status).toBe(404)
  })
})
