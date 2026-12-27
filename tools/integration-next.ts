#!/usr/bin/env bun
/**
 * GATE-02: creates an app from the `next` template (which is `apps/examples/next`), builds it, and
 * uses it from plain HTTP and from a real browser. Then checks that `bun run dev` serves both sides.
 *
 * Needs Chrome, Chromium, or Edge. Run it with `bun run test:next`.
 */

import { strict as assert } from "node:assert"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

const CLI = join(import.meta.dir, "../packages/cli/src/bin.ts")
const WORK = await mkdtemp(join(tmpdir(), "bunny-next-"))
const APP = join(WORK, "my-app")
const DEMO = { email: "demo@example.com", password: "demo-password" }
const windows = process.platform === "win32"

interface Server {
  stop(): Promise<void>
}

function start(command: readonly string[], cwd: string, env: Record<string, string>): Server {
  const child = Bun.spawn([process.execPath, ...command], {
    cwd,
    env: { ...process.env, ...env },
    stdout: "ignore",
    stderr: "inherit",
    // Its own process group on POSIX, so stopping it also stops what it started.
    detached: !windows,
  })
  return {
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return
      if (windows) Bun.spawnSync(["taskkill", "/T", "/F", "/PID", String(child.pid)])
      else process.kill(-child.pid, "SIGKILL")
      await child.exited
    },
  }
}

function freePort(): number {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() })
  const { port } = probe
  probe.stop(true)
  assert(port)
  return port
}

function isFree(port: number): boolean {
  try {
    Bun.serve({ port, fetch: () => new Response() }).stop(true)
    return true
  } catch {
    return false
  }
}

/** Waits until `check` returns something truthy. */
async function until<T>(what: string, check: () => Promise<T>, seconds = 30): Promise<T> {
  const deadline = Date.now() + seconds * 1000
  let last: unknown
  while (Date.now() < deadline) {
    try {
      const value = await check()
      if (value) return value
    } catch (e) {
      last = e
    }
    await Bun.sleep(100)
  }
  throw new Error(`timed out waiting for ${what}`, { cause: last })
}

const answers = (url: string) => async () => (await fetch(url, { redirect: "manual" })).status < 500

async function step(name: string, run: () => Promise<void>): Promise<void> {
  const from = performance.now()
  await run()
  console.log(`ok   ${name} (${Math.round(performance.now() - from)} ms)`)
}

function openBrowser(): Bun.WebView {
  const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
  const path = process.env.BUN_CHROME_PATH
  return new Bun.WebView({
    width: 900,
    height: 700,
    backend: {
      type: "chrome",
      url: false,
      ...(path ? { path } : windows && !Bun.which("chrome") && { path: chromeOnWindows(edge) }),
      // GitHub's Linux runners don't allow Chrome's sandbox.
      ...(process.env.CI && process.platform === "linux" && { argv: ["--no-sandbox"] }),
    },
  })
}

function chromeOnWindows(fallback: string): string {
  const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe"
  return Bun.file(chrome).size > 0 ? chrome : fallback
}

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
        return body.includes("Something went wrong") && body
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

/** Runs a command to its end and fails with its output. */
function run(command: readonly string[], cwd: string, env: Record<string, string> = {}): void {
  const { exitCode, stdout, stderr } = Bun.spawnSync([process.execPath, ...command], {
    cwd,
    env: { ...process.env, ...env },
  })
  assert.equal(exitCode, 0, `bun ${command.join(" ")}\n${stdout}${stderr}`)
}

async function create(): Promise<void> {
  await step("bunny init next", async () => {
    run([CLI, "init", "next", "--dir", APP, "--no-install"], WORK)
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
