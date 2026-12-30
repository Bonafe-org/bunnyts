#!/usr/bin/env bun
/**
 * GATE-02: creates an app from the `next` template (which is `apps/examples/next`), builds it, and
 * uses it from plain HTTP and from a real browser. Then checks that `bun run dev` serves both sides.
 *
 * `--heroui` uses the `next-heroui` template, whose pages are built from HeroUI components.
 *
 * Needs Chrome, Chromium, or Edge. Run it with `bun run test:next`.
 */

import { strict as assert } from "node:assert"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { freePort, openBrowser, run, start, step, until } from "./integration.ts"

// Test the components in this checkout, not the ones on the live site.
process.env.BUNNY_REGISTRY_URL = "http://127.0.0.1:9"

const TEMPLATE = process.argv.includes("--heroui") ? "next-heroui" : "next"
const CLI = join(import.meta.dir, "../packages/cli/src/bin.ts")
const WORK = await mkdtemp(join(tmpdir(), "bunny-next-"))
const APP = join(WORK, "my-app")
const DEMO = { email: "demo@example.com", password: "demo-password" }

function isFree(port: number): boolean {
  try {
    Bun.serve({ port, fetch: () => new Response() }).stop(true)
    return true
  } catch {
    return false
  }
}

const answers = (url: string) => async () => (await fetch(url, { redirect: "manual" })).status < 500

async function production(): Promise<void> {
  const api = `http://localhost:${freePort()}`
  const web = `http://localhost:${freePort()}`

  await step("next build", async () => run(["run", "--cwd", "web", "build"], APP, { API_URL: api }))

  await step("the browser bundle holds no server code", async () => {
    const chunks = new Bun.Glob("**/*.js").scan({ cwd: join(APP, "web/.next/static") })
    let count = 0
    for await (const chunk of chunks) {
      count++
      const source = await Bun.file(join(APP, "web/.next/static", chunk)).text()
      for (const secret of ["SESSION_SECRET", DEMO.password, "wrong_credentials"]) {
        assert(!source.includes(secret), `${chunk} contains ${secret}`)
      }
    }
    assert(count > 0, "no chunks found")
  })

  // The demo account doesn't exist in production, so only the web app runs in production mode.
  const apiServer = start(["src/app.ts"], APP, {
    PORT: new URL(api).port,
    NODE_ENV: "test",
    SESSION_SECRET: crypto.randomUUID() + crypto.randomUUID(),
  })
  const webServer = start(["run", "--cwd", "web", "next", "start", "-p", new URL(web).port], APP, {
    API_URL: api,
  })
  try {
    await until("the servers", async () => {
      return (await answers(`${api}/health`)()) && (await answers(web)())
    })
    await step("/api/* reaches the API, with its status and body intact", async () => {
      assert.deepEqual(await (await fetch(`${web}/api/health`)).json(), { ok: true })
      const wrong = {
        method: "POST",
        headers: { "content-type": "application/json", origin: web },
        body: JSON.stringify({ ...DEMO, password: "nope" }),
      }
      const direct = await fetch(`${api}/auth/login`, wrong)
      const proxied = await fetch(`${web}/api/auth/login`, wrong)
      assert.equal(proxied.status, 401)
      const code = async (res: Response) =>
        ((await res.json()) as { error: { code: string } }).error.code
      assert.equal(await code(proxied), await code(direct))
    })
    await step("a signed-out visitor is sent to the login page", async () => {
      const res = await fetch(`${web}/notes`, { redirect: "manual" })
      assert.equal(res.status, 307)
      assert.equal(new URL(res.headers.get("location") ?? "", web).pathname, "/")
    })
    await using view = openBrowser()
    await browser(view, web)
    await step("with the API down, the page fails without details", async () => {
      await apiServer.stop()
      await view.navigate(`${web}/notes`)
      const text = await until("the error page", async () => {
        const body = await view.evaluate<string>("document.body.innerText")
        return body.includes("Something went wrong") ? body : ""
      })
      assert(!text.includes(new URL(api).port), text)
    })
  } finally {
    await Promise.all([apiServer.stop(), webServer.stop()])
  }
}

/** Signs in, adds a note, and signs out, as a person would. */
async function browser(view: Bun.WebView, web: string): Promise<void> {
  const shows = (text: string) =>
    until(`"${text}" on the page`, async () =>
      (await view.evaluate<string>("document.body.innerText")).includes(text),
    )
  const fill = async (name: string, value: string) => {
    await view.click(`input[name=${name}]`, { clickCount: 3 })
    await view.type(value)
  }

  await step("browser: a wrong password shows the API's message and keeps the email", async () => {
    await view.navigate(web)
    await fill("email", DEMO.email)
    await fill("password", "nope")
    await view.click("button[type=submit]")
    await shows("Wrong email or password.")
    assert.equal(await view.evaluate("document.querySelector('[name=email]').value"), DEMO.email)
  })
  await step("browser: signing in opens the page rendered for that person", async () => {
    await fill("password", DEMO.password)
    await view.click("button[type=submit]")
    await shows(`Signed in as ${DEMO.email}`)
    const cookies = await view.evaluate<string>("document.cookie")
    assert(cookies.includes("csrf="), "the page needs the CSRF cookie")
    assert(!cookies.includes("sid="), "scripts must not see the session cookie")
  })
  await step("browser: the form checks input, then adds a note", async () => {
    await view.click("button[type=submit]")
    await shows("Give the note a title")
    await fill("title", "Written in a browser")
    await view.click("button[type=submit]")
    await until("the note in the list", async () =>
      view.evaluate("document.querySelector('li')?.textContent === 'Written in a browser'"),
    )
  })
  await step("browser: a write without the CSRF token is refused", async () => {
    const status = await view.evaluate(
      `fetch("/api/notes", { method: "POST", headers: { "content-type": "application/json" }, body: '{"title":"x"}' }).then((r) => r.status)`,
    )
    assert.equal(status, 403)
  })
  await step("browser: signing out ends the session", async () => {
    await view.click("button[type=button]")
    await shows("Password")
    await view.navigate(`${web}/notes`)
    await shows("Password")
  })
}

/** Uses the ports and the generated `.env.local` a new user gets. */
async function development(): Promise<void> {
  if (!isFree(3000) || !isFree(3001)) {
    if (process.env.CI) throw new Error("ports 3000 and 3001 are in use")
    console.log("skip bun run dev: port 3000 or 3001 is in use")
    return
  }
  await step("bun run dev serves the API and the web app", async () => {
    const dev = start(["run", "dev"], APP, {})
    try {
      await until("bun run dev", async () => {
        const res = await fetch("http://localhost:3000/api/health")
        return res.ok && (await answers("http://localhost:3000")())
      })
    } finally {
      await dev.stop()
    }
    await until("both ports to be released", async () => isFree(3000) && isFree(3001), 10)
  })
}

async function create(): Promise<void> {
  await step(`bunny init ${TEMPLATE}`, async () => {
    run([CLI, "init", TEMPLATE, "--dir", APP, "--no-install"], WORK)
    // The CLI may not be on npm at this version; this checkout's is used instead.
    const path = join(APP, "package.json")
    const manifest = (await Bun.file(path).json()) as { devDependencies: Record<string, string> }
    delete manifest.devDependencies["@bunnyts/cli"]
    await Bun.write(path, `${JSON.stringify(manifest, null, 2)}\n`)
  })
  await step("bun install", async () => run(["install"], APP))
  await step("bun test", async () => run(["test"], APP))
  await step("bunny check", async () => run([CLI, "check"], APP))
  await step("types of the web app", async () => run(["check", "--no-script", "-p", "web"], APP))
}

try {
  await create()
  await production()
  await development()
} finally {
  // On Windows a stopped server can hold its files a little longer.
  await rm(WORK, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
