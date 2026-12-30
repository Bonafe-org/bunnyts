/**
 * Checks, on the device, that the client works there: typed calls, sign-in, token renewal,
 * errors, cancellation, an upload, a stream, a WebSocket, and sign-out.
 *
 * `tools/integration-expo.ts` builds the app with this turned on and waits for the report.
 */

import { subscribe } from "@bunnyts/client"
import { ACCESS_KEY, REFRESH_KEY, type TokenStorage, createSession } from "./session"

export interface SelfTestResult {
  readonly name: string
  readonly ok: boolean
  readonly detail: string
}

export interface SelfTestOptions {
  readonly baseUrl: string
  readonly storage: TokenStorage
  readonly fetch: typeof fetch
  /** A small text file in the form this platform's `FormData` takes. */
  readonly file: (name: string, text: string) => unknown
  readonly email: string
  readonly password: string
}

function expect(condition: boolean, message: string): void {
  if (!condition) throw new Error(message)
}

export async function runSelfTest(options: SelfTestOptions): Promise<SelfTestResult[]> {
  const { baseUrl, storage } = options
  let refreshCalls = 0
  const counting: typeof fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith("/auth/refresh")) refreshCalls++
    return options.fetch(input, init)
  }) as typeof fetch
  let signedOut = 0
  const session = createSession({
    baseUrl,
    storage,
    fetch: counting,
    onSignedOut: () => void signedOut++,
  })
  const { api } = session

  const checks: Record<string, () => Promise<string>> = {
    "typed call": async () => {
      const health = await api.health()
      expect(health.ok === true, "GET /health did not answer { ok: true }")
      return "GET /health"
    },
    "refused when signed out": async () => {
      await session.signOut()
      const failure = (await api.me().catch((error: unknown) => error)) as { status?: number }
      expect(failure.status === 401, `expected 401, got ${failure.status}`)
      return "401"
    },
    "sign in stores both tokens": async () => {
      const wrong = (await session.signIn(options.email, "wrong").catch((e: unknown) => e)) as {
        status?: number
        code?: string
      }
      expect(
        wrong.status === 401 && wrong.code === "bad_credentials",
        "a wrong password was not refused",
      )
      await session.signIn(options.email, options.password)
      const access = await storage.get(ACCESS_KEY)
      const refresh = await storage.get(REFRESH_KEY)
      expect(access?.length === 64 && refresh?.length === 64, "tokens were not stored")
      return "stored"
    },
    "authenticated call": async () => {
      const me = await api.me()
      expect(me.email === options.email, `unexpected profile ${JSON.stringify(me)}`)
      return me.name
    },
    "stored session is restored": async () => {
      const again = createSession({ baseUrl, storage, fetch: options.fetch })
      expect(await again.restore(), "nothing to restore")
      expect((await again.api.me()).email === options.email, "the restored session was refused")
      return "restored"
    },
    "an expired token is renewed once": async () => {
      const before = await storage.get(REFRESH_KEY)
      // An access token the server doesn't know, as an expired one would be.
      await storage.set(ACCESS_KEY, "0".repeat(64))
      await session.restore()
      refreshCalls = 0
      const profiles = await Promise.all([api.me(), api.me(), api.me()])
      expect(
        profiles.every((me) => me.email === options.email),
        "a call failed after renewal",
      )
      expect(refreshCalls === 1, `renewed ${refreshCalls} times for three calls`)
      const after = await storage.get(REFRESH_KEY)
      expect(after !== null && after !== before, "the refresh token was not replaced")
      return "1 renewal for 3 calls"
    },
    "an error has its status and code": async () => {
      const failure = (await api.notes
        .get({ params: { id: "nope" } })
        .catch((e: unknown) => e)) as { status?: number; code?: string }
      expect(
        failure.status === 404 && failure.code === "note_missing",
        `got ${failure.status} ${failure.code}`,
      )
      const note = await api.notes.get({ params: { id: "n1" } })
      expect(note.title === "Buy carrots", "wrong note")
      return "404 note_missing"
    },
    "a signal cancels a request": async () => {
      const controller = new AbortController()
      const from = Date.now()
      setTimeout(() => controller.abort(), 300)
      const failure = await api.slow({ signal: controller.signal }).catch((e: unknown) => e)
      const took = Date.now() - from
      expect(failure instanceof Error, "the cancelled call did not fail")
      expect(took < 5_000, `the call took ${took} ms`)
      return `${(failure as Error).name} after ${took} ms`
    },
    "a file upload": async () => {
      const body = new FormData()
      body.append("file", options.file("hello.txt", "hello from the device") as Blob)
      const uploaded = await api.upload({ body })
      expect(
        uploaded.text === "hello from the device",
        `the server read ${JSON.stringify(uploaded)}`,
      )
      return `${uploaded.name}, ${uploaded.bytes} bytes`
    },
    "a stream arrives as it is sent": async () => {
      const arrivals: number[] = []
      const data: string[] = []
      for await (const event of subscribe("/ticks", {
        baseUrl,
        fetch: options.fetch,
        headers: () => ({ authorization: `Bearer ${session.accessToken() ?? ""}` }),
      })) {
        arrivals.push(Date.now())
        data.push(`${event.type}:${event.data}`)
      }
      expect(data.join(",") === "tick:1,tick:2,tick:3", `got ${data.join(",")}`)
      const spread = arrivals[2]! - arrivals[0]!
      // The server waits 150 ms between events. Buffered, they would arrive together.
      expect(spread >= 150, `events arrived ${spread} ms apart, so the response was buffered`)
      return `3 events over ${spread} ms`
    },
    "a WebSocket route answers": async () => {
      const socket = new WebSocket(`${baseUrl.replace(/^http/, "ws")}/echo`)
      const ask = (token: string) =>
        new Promise<{ echo?: string; user?: string; error?: string }>((answer, fail) => {
          socket.onmessage = (event) => answer(JSON.parse(String(event.data)))
          socket.onerror = () => fail(new Error("the socket failed"))
          socket.onclose = (event) => fail(new Error(`the socket closed (${event.code})`))
          socket.send(JSON.stringify({ token, text: "hello" }))
        })
      try {
        await new Promise<void>((open, fail) => {
          socket.onopen = () => open()
          socket.onerror = () => fail(new Error("the socket did not open"))
        })
        const refused = await ask("0".repeat(64))
        expect(refused.error === "unauthorized", `a wrong token got ${JSON.stringify(refused)}`)
        const answer = await ask(session.accessToken() ?? "")
        expect(
          answer.echo === "hello" && answer.user === options.email,
          `got ${JSON.stringify(answer)}`,
        )
        return `echo as ${answer.user}`
      } finally {
        socket.onclose = null
        socket.close()
      }
    },
    "sign out clears the device and ends the session": async () => {
      const old = await storage.get(ACCESS_KEY)
      await session.signOut()
      expect((await storage.get(ACCESS_KEY)) === null, "the access token is still stored")
      expect((await storage.get(REFRESH_KEY)) === null, "the refresh token is still stored")
      const res = await options.fetch(`${baseUrl}/me`, {
        headers: { authorization: `Bearer ${old}` },
      })
      expect(res.status === 401, `the old token still works (${res.status})`)
      return "cleared"
    },
    "a session that can't be renewed signs out": async () => {
      await session.signIn(options.email, options.password)
      const stolen = (await storage.get(REFRESH_KEY))!
      // Someone else uses the refresh token first, so this device's copy is spent.
      const res = await options.fetch(`${baseUrl}/auth/refresh`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refresh: stolen }),
      })
      expect(res.status === 200, "the first use of the refresh token failed")
      await storage.set(ACCESS_KEY, "0".repeat(64))
      await session.restore()
      signedOut = 0
      const failure = (await api.me().catch((e: unknown) => e)) as { status?: number }
      expect(failure.status === 401, `expected 401, got ${failure.status}`)
      expect(signedOut === 1, `signed out ${signedOut} times`)
      expect((await storage.get(REFRESH_KEY)) === null, "tokens were kept after the session ended")
      return "signed out"
    },
  }

  const results: SelfTestResult[] = []
  for (const [name, check] of Object.entries(checks)) {
    try {
      // A check that never settles, such as a Keychain call that waits, fails by name
      // and the rest still run.
      let timer: ReturnType<typeof setTimeout> | undefined
      const late = new Promise<never>((_, fail) => {
        timer = setTimeout(() => fail(new Error("no result within 20 s")), 20_000)
      })
      try {
        results.push({ name, ok: true, detail: await Promise.race([check(), late]) })
      } finally {
        clearTimeout(timer)
      }
    } catch (error) {
      results.push({
        name,
        ok: false,
        detail: String(error instanceof Error ? error.message : error).slice(0, 500),
      })
    }
  }
  return results
}
