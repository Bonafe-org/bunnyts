import { describe, expect, test } from "bun:test"
import { pack, unpack } from "msgpackr"
import { buildEnvelope, Envelope, EventInput, subjectFor } from "../src/domain/envelope.ts"

const projectId = "0190a8f0-0000-7000-8000-000000000001"
const actor = { id: "0190a8f0-0000-7000-8000-000000000002", kind: "agent" } as const

describe("event envelope", () => {
  test("fills defaults and validates against the stored schema", () => {
    const input = EventInput.parse({ type: "test.run.finished", schemaVersion: 1, payload: {} })
    const e = buildEnvelope(input, { projectId, actor, now: new Date("2026-12-27T00:00:00Z") })
    expect(Envelope.parse(e)).toEqual(e)
    expect(e.specVersion).toBe(1)
    expect(e.time).toBe("2026-12-27T00:00:00.000Z")
    expect(e.context).toEqual({})
    expect(e.causationId).toBeUndefined()
  })

  test("keeps a client-supplied id so retries are idempotent", () => {
    const id = "0190a8f0-0000-7000-8000-0000000000aa"
    const input = EventInput.parse({
      id,
      type: "build.done",
      schemaVersion: 2,
      payload: { ok: true },
    })
    expect(buildEnvelope(input, { projectId, actor }).id).toBe(id)
    expect(buildEnvelope(input, { projectId, actor }).id).toBe(id)
  })

  test("the client cannot set project or actor", () => {
    const bad = { type: "a.b", schemaVersion: 1, payload: {}, projectId, actor }
    expect(EventInput.safeParse(bad).success).toBe(false)
  })

  test.each(["Build.Done", "single", "a..b", "a.b-c", ""])("rejects event type %p", (type) => {
    expect(EventInput.safeParse({ type, schemaVersion: 1, payload: {} }).success).toBe(false)
  })

  test("rejects unknown context keys and non-positive versions", () => {
    const base = { type: "a.b", payload: {} }
    expect(EventInput.safeParse({ ...base, schemaVersion: 0 }).success).toBe(false)
    expect(
      EventInput.safeParse({ ...base, schemaVersion: 1, context: { secret: "x" } }).success,
    ).toBe(false)
  })

  test("drops a malformed traceparent instead of storing it", () => {
    const input = EventInput.parse({ type: "a.b", schemaVersion: 1, payload: {} })
    expect(
      buildEnvelope(input, { projectId, actor, traceparent: "junk" }).traceparent,
    ).toBeUndefined()
    const tp = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01"
    expect(buildEnvelope(input, { projectId, actor, traceparent: tp }).traceparent).toBe(tp)
  })

  test("survives a MessagePack round trip unchanged", () => {
    const input = EventInput.parse({
      type: "bench.sample.recorded",
      schemaVersion: 1,
      payload: { p99: 1.5, tags: ["a"], nested: { n: null } },
      context: { commit: "abc123", branch: "main" },
      provenance: { tool: { name: "bun", version: "1.5.0" } },
    })
    const e = buildEnvelope(input, { projectId, actor })
    expect(Envelope.parse(unpack(pack(e)))).toEqual(e)
  })

  test("subject is prefix.v1.project.type", () => {
    expect(subjectFor("warren", { projectId, type: "test.run.finished" })).toBe(
      `warren.v1.${projectId}.test.run.finished`,
    )
  })
})
