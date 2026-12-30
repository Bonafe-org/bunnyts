import { afterAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { subscribe } from "@bunnyts/client"
import { buildApp } from "../src/app.ts"
import { ScriptedModel } from "../src/model.ts"

const dataDir = await mkdtemp(join(tmpdir(), "bunny-agent-"))
let app = buildApp({ model: new ScriptedModel({}), dataDir })
afterAll(async () => {
  app.close()
  await rm(dataDir, { recursive: true, force: true })
})

async function call(method: string, path: string, user: string, body?: unknown) {
  const res = await app.fetch(
    new Request(`http://local${path}`, {
      method,
      headers: {
        authorization: `Bearer ${user}`,
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  )
  const text = await res.text()
  return {
    status: res.status,
    text,
    json: text.startsWith("{") ? (JSON.parse(text) as Record<string, unknown>) : {},
  }
}

describe("agent example", () => {
  test("the agent reads the caller's order through the API route", async () => {
    const run = await call("POST", "/support/threads/t1/runs", "ada", {
      input: { message: "Where is order A-1001?" },
    })
    expect(run.status).toBe(200)
    expect(run.text).toContain("Keyboard")
  })

  test("a tool can't read what the caller can't", async () => {
    const run = await call("POST", "/support/threads/t1/runs", "bob", {
      input: { message: "Where is order A-1001?" },
    })
    expect(run.status).toBe(200)
    expect(run.text).not.toContain("Keyboard")
    expect(run.text).toContain("order_not_found")
  })

  test("a refund waits for approval, and survives a restart while it waits", async () => {
    const asked = await call("POST", "/support/threads/refund/runs", "ada", {
      input: { message: "Please refund order A-1001" },
    })
    expect(asked.status).toBe(200)
    expect((await call("GET", "/orders/A-1001", "ada")).json.refunded).toBe(false)

    // A new process, with the same files.
    app.close()
    app = buildApp({ model: new ScriptedModel({}), dataDir })

    const waiting = await call("GET", "/support/threads/refund/state", "ada")
    expect(waiting.text).toContain("Refund order A-1001?")
    expect((await call("GET", "/support/threads/refund/state", "bob")).status).toBe(404)
    expect(
      (await call("POST", "/support/threads/refund/runs", "ada", { resume: { approved: "yes" } }))
        .status,
    ).toBe(400)

    const done = await call("POST", "/support/threads/refund/runs", "ada", {
      resume: { approved: true },
    })
    expect(done.text).toContain("was refunded")
    expect((await call("GET", "/orders/A-1001", "ada")).json.refunded).toBe(true)
  })

  test("streams over HTTP to the typed client's subscribe()", async () => {
    const server = Bun.serve({ port: 0, fetch: app.fetch })
    try {
      const events: string[] = []
      let usage = 0
      for await (const event of subscribe(`${server.url.origin}/support/threads/s1/runs/stream`, {
        headers: { authorization: "Bearer ada" },
        body: { input: { message: "Where is order A-1001?" } },
      })) {
        events.push(event.type)
        if (event.type === "end") {
          usage = (JSON.parse(event.data) as { usage: { total: { totalTokens: number } } }).usage
            .total.totalTokens
        }
      }
      expect(events).toContain("updates")
      expect(events.at(-1)).toBe("end")
      expect(usage).toBeGreaterThan(0)
    } finally {
      await server.stop(true)
    }
  })

  test("a user who spent their budget is refused until the window passes", async () => {
    const small = buildApp({ model: new ScriptedModel({}), tokensPerMinute: 10 })
    try {
      const send = () =>
        small.fetch(
          new Request("http://local/support/threads/b1/runs", {
            method: "POST",
            headers: { authorization: "Bearer ada", "content-type": "application/json" },
            body: JSON.stringify({ input: { message: "Where is order A-1001?" } }),
          }),
        )
      expect((await send()).status).toBe(200)
      const refused = await send()
      expect(refused.status).toBe(429)
      expect(((await refused.json()) as { error: { code: string } }).error.code).toBe(
        "budget_exceeded",
      )
    } finally {
      small.close()
    }
  })
})
