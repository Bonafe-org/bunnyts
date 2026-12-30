/**
 * Compute tasks through a real Warren control plane and PostgreSQL: discovery by label,
 * a result stored on the task, and failures that end the task instead of repeating.
 * Skipped unless WARREN_TEST_DATABASE_URL is set.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { SQL } from "bun"
import { capabilityLabel, computeKind, ComputeResult } from "bunny-warren/compute"
import { Worker } from "bunny-warren/worker"
import { generateToken, hashToken } from "../../warren/src/auth.ts"
import { ensureBootstrapAdmin } from "../../warren/src/bootstrap.ts"
import { startServer, type WarrenServer } from "../../warren/src/http/server.ts"
import { resetDatabase, until } from "../../warren/test/helpers.ts"
import { type ComputeBackend, ComputeRegistry } from "../src/backend.ts"
import { TypeScriptBackend } from "../src/typescript/backend.ts"
import { computeHandlers, computeLabels } from "../src/worker.ts"
import { fakeNative, HELLO_SHA256, workspace, type Workspace } from "./helpers.ts"

const DB_URL = process.env["WARREN_TEST_DATABASE_URL"]

describe.skipIf(DB_URL === undefined)("compute worker", () => {
  let sql: SQL
  let server: WarrenServer
  let base: string
  let ws: Workspace
  const admin = generateToken()
  const workers: Worker[] = []
  const realLog = console.log

  async function call(method: string, path: string, token: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, json: (await res.json()) as any }
  }

  /** A project, its owner, and a compute worker built from `backends`. */
  async function setup(backends: ComputeBackend[]) {
    const mk = async (kind: string) => {
      const r = await call("POST", "/v1/actors", admin, {
        kind,
        name: `${kind}-${Bun.randomUUIDv7().slice(-12)}`,
      })
      return { id: r.json.actor.id as string, token: r.json.token as string }
    }
    const owner = await mk("human")
    const w = await mk("worker")
    const p = await call("POST", "/v1/projects", owner.token, {
      slug: `cp-${Bun.randomUUIDv7().slice(-12)}`,
      name: "Compute",
    })
    const id: string = p.json.project.id
    await call("PUT", `/v1/projects/${id}/members/${w.id}`, owner.token, { role: "member" })

    const registry = new ComputeRegistry({ backends, roots: [ws.root] })
    await registry.refresh()
    const worker = new Worker({
      url: `${base.replace("http", "ws")}/v1/worker/connect`,
      token: w.token,
      labels: computeLabels(registry),
      handlers: computeHandlers(registry),
    })
    workers.push(worker)
    await worker.start()

    const get = async (taskId: string) =>
      (await call("GET", `/v1/projects/${id}/tasks/${taskId}`, owner.token)).json.task
    return {
      id,
      owner,
      hash: async (input: Record<string, unknown>) => {
        const t = await call("POST", `/v1/projects/${id}/tasks`, owner.token, {
          kind: computeKind("content.hash"),
          requiredLabels: [capabilityLabel("content.hash")],
          input: { schemaVersion: 1, capability: "content.hash", input },
        })
        expect(t.status).toBe(201)
        const taskId = t.json.task.id as string
        await until(
          async () => ["succeeded", "failed", "cancelled"].includes((await get(taskId)).state),
          15_000,
        )
        return get(taskId)
      },
    }
  }

  beforeAll(async () => {
    console.log = () => {}
    ws = await workspace()
    sql = new SQL(DB_URL!)
    await resetDatabase(sql)
    await ensureBootstrapAdmin(sql, hashToken(admin))
    server = startServer({
      sql,
      host: "127.0.0.1",
      port: 0,
      hub: { heartbeatMs: 100, leaseTtlMs: 3000, sweepMs: 100 },
    })
    base = `http://127.0.0.1:${server.port}`
  })

  afterAll(async () => {
    for (const worker of workers) await worker[Symbol.asyncDispose]()
    await server?.[Symbol.asyncDispose]()
    await sql?.close()
    await ws?.[Symbol.asyncDispose]()
    console.log = realLog
  })

  test("a worker's capabilities and backends are visible as labels", async () => {
    const s = await setup([fakeNative("ok"), new TypeScriptBackend()])
    const listed = await call("GET", `/v1/projects/${s.id}/workers`, s.owner.token)
    expect(listed.json.workers[0].labels.sort()).toEqual([
      "compute-backend:fake",
      "compute-backend:typescript",
      "compute:code.search",
      "compute:content.hash",
      "compute:filesystem.scan",
      "compute:repository.diff",
    ])
  })

  test("a task runs on the preferred backend and stores a contract result", async () => {
    const s = await setup([fakeNative("ok"), new TypeScriptBackend()])
    const task = await s.hash({ root: ws.root, paths: ["a.txt", "missing"] })
    expect(task.state).toBe("succeeded")
    const result = ComputeResult.parse(task.result)
    expect(result.provenance.backend).toBe("fake")
    expect(result.output).toEqual({
      algorithm: "sha256",
      files: [
        { path: "a.txt", sha256: HELLO_SHA256, bytes: 5 },
        { path: "missing", error: "not_found" },
      ],
    })
  })

  test("a broken native backend still gives the right answer, marked as a fallback", async () => {
    const s = await setup([fakeNative("crash"), new TypeScriptBackend()])
    const task = await s.hash({ root: ws.root, paths: ["a.txt"] })
    expect(task.state).toBe("succeeded")
    const result = ComputeResult.parse(task.result)
    expect(result.provenance.backend).toBe("typescript")
    expect(result.provenance.fallback).toEqual({ from: "fake", code: "backend_failed" })
  })

  test("a root that was not authorised fails once, without retrying", async () => {
    const s = await setup([new TypeScriptBackend()])
    const task = await s.hash({ root: ws.outside, paths: ["secret.txt"] })
    expect(task.state).toBe("failed")
    expect(task.attempt).toBe(1)
    expect(task.error).toContain("invalid_input")
    expect(JSON.stringify(task)).not.toContain("do not read")
  })
})
