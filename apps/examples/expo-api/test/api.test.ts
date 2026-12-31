import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { buildApp } from "../src/app.ts"
import { CLIENT_DIR, generated } from "../src/generate-client.ts"
import { tokenStore } from "../src/tokens.ts"

const reports: unknown[] = []
const app = buildApp({ onReport: (report) => reports.push(report) })

describe("expo example API", () => {
  test("the client in the Expo app matches the routes", async () => {
    const { runtime, declaration } = generated()
    const fix = "Fix: bun run client, in apps/examples/expo-api."
    expect(await Bun.file(join(CLIENT_DIR, "client.js")).text(), fix).toBe(runtime)
    expect(await Bun.file(join(CLIENT_DIR, "client.d.ts")).text(), fix).toBe(declaration)
  })

  test("a refresh token works once, and reusing it ends the session", () => {
    const tokens = tokenStore()
    const first = tokens.signIn("ada")
    const second = tokens.rotate(first.refresh)!
    expect(tokens.verify(first.access)).toBeNull()
    expect(tokens.verify(second.access)).toBe("ada")
    expect(tokens.rotate(first.refresh)).toBeNull()
    expect(tokens.verify(second.access)).toBeNull()
    expect(tokens.rotate(second.refresh)).toBeNull()
  })

  test("an access token expires", async () => {
    const tokens = tokenStore({ accessTtlMs: 20 })
    const pair = tokens.signIn("ada")
    expect(tokens.verify(pair.access)).toBe("ada")
    await Bun.sleep(40)
    expect(tokens.verify(pair.access)).toBeNull()
  })

  test("takes a self-test report, and refuses an oversized one", async () => {
    const send = (results: unknown) =>
      app.fetch(
        new Request("http://local/selftest/report", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ platform: "test", results }),
        }),
      )
    expect((await send([{ name: "a", ok: true, detail: "" }])).status).toBe(204)
    expect(reports).toHaveLength(1)
    expect((await send(Array(51).fill({ name: "a", ok: true, detail: "" }))).status).toBe(400)
  })
})

test("the WebSocket answers a signed-in user and no one else", async () => {
  const tokens = tokenStore()
  const api = buildApp({ tokens })
  const server = Bun.serve({ port: 0, fetch: api.fetch, websocket: api.websocket! })
  const socket = new WebSocket(`ws://localhost:${server.port}/echo`)
  const ask = (token: string) =>
    new Promise<unknown>((answer) => {
      socket.onmessage = (event) => answer(JSON.parse(String(event.data)))
      socket.send(JSON.stringify({ token, text: "hi" }))
    })
  try {
    await new Promise((open) => (socket.onopen = open))
    expect(await ask("0".repeat(64))).toEqual({ error: "unauthorized" })
    expect(await ask(tokens.signIn("ada").access)).toEqual({ echo: "hi", user: "ada" })
  } finally {
    socket.close()
    await server.stop(true)
  }
})
