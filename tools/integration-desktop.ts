#!/usr/bin/env bun
/**
 * GATE-04: creates an app from the `desktop` template (which is `apps/examples/desktop`), builds it
 * with Tauri, and opens its window. The API must start with the app, answer only with the token, and
 * end with the app, also when the app is killed. Then the same UI against an API on a server.
 *
 * Needs Rust and Tauri's system packages, Chrome or Edge, and a display (`xvfb-run` on Linux).
 * Run it with `bun run test:desktop`. Set `CARGO_TARGET_DIR` to keep Rust's build between runs.
 * `--next` uses the `desktop-next` template, whose page is exported from Next.js (GATE-03).
 * `--installer` also makes this system's package and looks for the API in it. On Windows that
 * installs the app, so it is meant for CI.
 */

import { strict as assert } from "node:assert"
import { existsSync } from "node:fs"
import { copyFile, mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { networkInterfaces, tmpdir } from "node:os"
import { join } from "node:path"
import { freePort, openBrowser, run, start, step, until, windows } from "./integration.ts"

// Test the components in this checkout, not the ones on the live site.
process.env.BUNNY_REGISTRY_URL = "http://127.0.0.1:9"

const TEMPLATE = process.argv.includes("--next") ? "desktop-next" : "desktop"
const CLI = join(import.meta.dir, "../packages/cli/src/bin.ts")
// The real path: macOS keeps temporary files behind a symlink (`/var`), and Tauri refuses to
// start a program whose own path goes through one.
const WORK = await realpath(await mkdtemp(join(tmpdir(), "bunny-desktop-")))
const APP = join(WORK, "my-app")
const TARGET = process.env.CARGO_TARGET_DIR ?? join(WORK, "target")
const EXE = windows ? ".exe" : ""

interface Desktop {
  readonly process: Bun.Subprocess
  readonly data: string
  /** Everything the app and its API printed so far. */
  output(): string
}

const opened: Desktop[] = []

async function open(executable: string, name: string): Promise<Desktop> {
  const data = join(WORK, `data-${name}`)
  await mkdir(data, { recursive: true })
  const child = Bun.spawn([executable], {
    cwd: WORK,
    env: {
      ...process.env,
      MY_BUNNY_APP_DATA: data,
      WEBVIEW2_USER_DATA_FOLDER: join(data, "webview"),
    },
    stdout: "pipe",
    stderr: "inherit",
  })
  let text = ""
  void (async () => {
    const decoder = new TextDecoder()
    for await (const chunk of child.stdout) text += decoder.decode(chunk, { stream: true })
  })()
  const desktop = { process: child, data, output: () => text }
  opened.push(desktop)
  return desktop
}

/** Closes the window on Windows, and asks the process to end elsewhere. */
function close({ process: { pid } }: Desktop): void {
  if (windows) Bun.spawnSync(["taskkill", "/PID", String(pid)])
  else process.kill(pid, "SIGTERM")
}

const ended = (desktop: Desktop) => async () =>
  desktop.process.exitCode !== null || desktop.process.signalCode !== null

const refuses = (url: string) => async () => {
  try {
    await fetch(url)
    return false
  } catch {
    return true
  }
}

/** Processes still running from an executable called `name`, whose arguments include `data`. */
function running(name: string, data: string): string {
  return windows
    ? Bun.spawnSync(["tasklist", "/NH", "/FI", `IMAGENAME eq ${name}.exe`])
        .stdout.toString()
        .split("\n")
        .filter((line) => line.startsWith(name))
        .join("\n")
    : Bun.spawnSync(["pgrep", "-fl", `${name} ${data}`]).stdout.toString()
}

async function build(script: string, env: Record<string, string>, ...args: string[]) {
  const command = ["run", script, "--debug", "--no-bundle", ...args]
  await step(`bun run ${script}`, async () =>
    run(command, APP, { CARGO_TARGET_DIR: TARGET, ...env }),
  )
}

/** The app with the API inside. */
async function local(): Promise<void> {
  await build("build", {})
  await step("the page holds no server code", async () => {
    const folder = join(APP, "ui/out")
    let scripts = 0
    for await (const path of new Bun.Glob("**/*").scan({ cwd: folder })) {
      if (path.endsWith(".js")) scripts++
      const text = await Bun.file(join(folder, path)).text()
      for (const server of ["CREATE TABLE", "bun:sqlite", "wrong_token"]) {
        assert(!text.includes(server), `${path} contains ${server}`)
      }
    }
    assert(scripts > 0, `no scripts in ${folder}`)
  })
  // The next build replaces these.
  const folder = join(WORK, "local")
  await mkdir(folder)
  const [app, api] = ["my-bunny-app", "my-bunny-app-api"]
  for (const name of [app, api]) {
    await copyFile(join(TARGET, "debug", name + EXE), join(folder, name + EXE))
  }

  for (const ending of ["closed", "killed"] as const) {
    const desktop = await open(join(folder, app + EXE), ending)
    let url = ""
    await step("the window opens, and its page reads the notes with the token", async () => {
      await until(
        "a 200 for GET /notes",
        async () => {
          assert.equal(desktop.process.exitCode, null, "the app ended")
          return /"path":"\/notes","status":200/.test(desktop.output())
        },
        90,
      )
      const { port } = JSON.parse(desktop.output().split("\n")[0] ?? "") as { port: number }
      url = `http://127.0.0.1:${port}/notes`
    })
    if (ending === "closed") {
      await step("another program is refused without the token, and from the network", async () => {
        assert.equal((await fetch(url)).status, 401)
        const wrong = { authorization: `Bearer ${"0".repeat(64)}` }
        assert.equal((await fetch(url, { headers: wrong })).status, 401)
        assert.equal((await fetch(url, { headers: { origin: "https://example.com" } })).status, 403)
        const outside = Object.values(networkInterfaces())
          .flatMap((list) => list ?? [])
          .find((address) => address.family === "IPv4" && !address.internal)
        if (outside) assert(await refuses(url.replace("127.0.0.1", outside.address))())
      })
    }
    await step(`when the app is ${ending}, the API closes its database and ends`, async () => {
      const wal = join(desktop.data, "notes.sqlite-wal")
      assert(existsSync(wal), "the database should be open")
      if (ending === "closed") close(desktop)
      else desktop.process.kill("SIGKILL")
      await until("the app to end", ended(desktop), 10)
      await until("the port to close", refuses(url), 10)
      await until("the process to end", async () => running(api, desktop.data) === "", 10)
      // SQLite removes this file only when the database is closed, so the API wasn't just killed.
      assert(!existsSync(wal), "the database was left open")
    })
  }
}

/** What a user downloads must hold the API too. */
async function installer(): Promise<void> {
  const kind = { darwin: "app", linux: "deb", win32: "nsis" }[process.platform as string]
  assert(kind)
  await step(`tauri bundle --bundles ${kind}`, async () =>
    run(["tauri", "bundle", "--debug", "--bundles", kind], APP, { CARGO_TARGET_DIR: TARGET }),
  )
  await step("the package holds the app and the API", async () => {
    const folder = join(TARGET, "debug/bundle")
    const find = (glob: string) => {
      const [path] = new Bun.Glob(glob).scanSync({ cwd: folder, onlyFiles: false })
      assert(path, `no ${glob} in ${folder}`)
      return join(folder, path)
    }
    if (kind === "app") {
      const app = find("macos/*.app")
      for (const name of ["my-bunny-app", "my-bunny-app-api"]) {
        assert(existsSync(join(app, "Contents/MacOS", name)), `no ${name}`)
      }
    } else if (kind === "deb") {
      const listed = Bun.spawnSync(["dpkg", "-c", find("deb/*.deb")]).stdout.toString()
      for (const name of ["my-bunny-app", "my-bunny-app-api"]) {
        assert(listed.includes(`usr/bin/${name}\n`), listed)
      }
    } else {
      const into = join(WORK, "installed")
      const setup = Bun.spawnSync([find("nsis/*-setup.exe"), "/S", `/D=${into}`])
      assert.equal(setup.exitCode, 0)
      for (const name of ["my-bunny-app.exe", "my-bunny-app-api.exe"]) {
        assert(existsSync(join(into, name)), `no ${name}`)
      }
    }
  })
}

/** The same UI, with the API on a server. */
async function remote(): Promise<void> {
  const url = `http://localhost:${freePort()}`
  const key = crypto.randomUUID() + crypto.randomUUID()
  const csp = `default-src 'self'; connect-src ipc: http://ipc.localhost ${url}`
  const config = JSON.stringify({ app: { security: { csp } } })
  const env = { CARGO_TARGET_DIR: TARGET, VITE_API_URL: url, NEXT_PUBLIC_API_URL: url }
  await step("bun run build:remote", async () =>
    run(
      ["tauri", "build", "--debug", "--no-bundle"].concat(
        ["--config", "src-tauri/remote.json", "--config", config],
        ["--", "--no-default-features"],
      ),
      APP,
      env,
    ),
  )

  const log = join(WORK, "remote.log")
  const api = start(
    ["src/app.ts"],
    APP,
    { PORT: new URL(url).port, API_TOKEN: key, DATABASE: ":memory:" },
    Bun.file(log),
  )
  const page = Bun.serve({
    port: 1420,
    async fetch(req) {
      const { pathname } = new URL(req.url)
      return new Response(Bun.file(join(APP, "ui/out", pathname === "/" ? "index.html" : pathname)))
    },
  })
  try {
    await until("the API", async () => (await fetch(`${url}/notes`)).status === 401)
    await step("the window opens, and its page reaches the server", async () => {
      const before = (await Bun.file(log).text()).split("wrong_token").length
      const desktop = await open(join(TARGET, "debug", `my-bunny-app${EXE}`), "remote")
      await until(
        "a request from the page",
        async () => {
          assert.equal(desktop.process.exitCode, null, "the app ended")
          return (await Bun.file(log).text()).split("wrong_token").length > before
        },
        90,
      )
      assert.equal(running("my-bunny-app-api", desktop.data), "", "it must not start an API")
      close(desktop)
      await until("the app to end", ended(desktop), 10)
    })
    await using view = openBrowser()
    await view.navigate("http://localhost:1420")
    await form(view, key)
  } finally {
    page.stop(true)
    await api.stop()
  }
}

/** The page as a person uses it, in Chrome, which every system can drive. */
async function form(view: Bun.WebView, key: string): Promise<void> {
  const shows = (text: string) =>
    until(`"${text}" on the page`, async () =>
      (await view.evaluate<string>("document.body.innerText")).includes(text),
    )
  await step("a wrong key is refused, and the right one opens the notes", async () => {
    await shows("Access key")
    await view.click("input[name=token]")
    await view.type("nope")
    await view.click("button[type=submit]")
    await shows("Wrong access key.")
    await view.click("input[name=token]", { clickCount: 3 })
    await view.type(key)
    await view.click("button[type=submit]")
    await shows("Title")
  })
  await step("a refused note keeps its text, and a good one is added", async () => {
    await view.click("input[name=title]")
    await view.type("  ")
    await view.click("button[type=submit]")
    await shows("Give the note a title")
    await view.click("input[name=title]", { clickCount: 3 })
    await view.type("Written in a window")
    await view.click("button[type=submit]")
    await until("the note in the list", async () =>
      view.evaluate("document.querySelector('li')?.textContent === 'Written in a window'"),
    )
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
}

try {
  await create()
  await local()
  if (process.argv.includes("--installer")) await installer()
  await remote()
} catch (e) {
  const last = opened.at(-1)
  if (last) {
    console.error(`The last window printed:\n${last.output() || "(nothing)"}`)
    if (!windows) {
      const all = Bun.spawnSync(["ps", "-eo", "pid,ppid,stat,etime,args"])
      console.error(all.stdout.toString())
    }
  }
  throw e
} finally {
  for (const { process: child } of opened) if (child.exitCode === null) child.kill("SIGKILL")
  // On Windows a stopped program can hold its files a little longer.
  await rm(WORK, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
}
