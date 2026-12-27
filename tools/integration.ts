/** What the integration scripts share: processes, ports, waiting, and a browser. */

import { strict as assert } from "node:assert"

export const windows = process.platform === "win32"

export interface Server {
  stop(): Promise<void>
}

export function start(
  command: readonly string[],
  cwd: string,
  env: Record<string, string>,
  stdout: "ignore" | Bun.BunFile = "ignore",
): Server {
  const child = Bun.spawn([process.execPath, ...command], {
    cwd,
    env: { ...process.env, ...env },
    stdout,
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

export function freePort(): number {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() })
  const { port } = probe
  probe.stop(true)
  assert(port)
  return port
}

/** Waits until `check` returns something truthy. */
export async function until<T>(what: string, check: () => Promise<T>, seconds = 30): Promise<T> {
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

export async function step(name: string, run: () => Promise<void>): Promise<void> {
  const from = performance.now()
  await run()
  console.log(`ok   ${name} (${Math.round(performance.now() - from)} ms)`)
}

export function openBrowser(): Bun.WebView {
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

/** Runs a command to its end and fails with its output. */
export function run(
  command: readonly string[],
  cwd: string,
  env: Record<string, string> = {},
): void {
  const { exitCode, stdout, stderr } = Bun.spawnSync([process.execPath, ...command], {
    cwd,
    env: { ...process.env, ...env },
  })
  assert.equal(exitCode, 0, `bun ${command.join(" ")}\n${stdout}${stderr}`)
}
