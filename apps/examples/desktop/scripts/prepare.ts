/**
 * Makes what the Rust build expects: the icons, from `src-tauri/icon.svg`, and the API compiled
 * for the platform being built. Tauri runs it before each build. `--no-sidecar` skips the API.
 */

import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { $ } from "bun"

/** Tauri names a sidecar after Rust's target, and Bun has its own names for them. */
const TARGETS: Readonly<Record<string, string>> = {
  "aarch64-apple-darwin": "bun-darwin-arm64",
  "aarch64-pc-windows-msvc": "bun-windows-arm64",
  "aarch64-unknown-linux-gnu": "bun-linux-arm64",
  "x86_64-apple-darwin": "bun-darwin-x64",
  "x86_64-pc-windows-msvc": "bun-windows-x64",
  "x86_64-unknown-linux-gnu": "bun-linux-x64",
}

$.cwd(fileURLToPath(new URL("..", import.meta.url)))

if (!existsSync(new URL("../src-tauri/icons/icon.ico", import.meta.url))) {
  await $`bun tauri icon src-tauri/icon.svg --output src-tauri/icons`.quiet()
}

if (!process.argv.includes("--no-sidecar")) {
  const host = /^host: (.*)$/m.exec(await $`rustc -vV`.text())?.[1]
  const triple = process.env.TAURI_ENV_TARGET_TRIPLE || host
  const target = triple && TARGETS[triple]
  if (!target) throw new Error(`No sidecar target for ${triple}`)
  const name = `my-bunny-app-api-${triple}${triple.includes("windows") ? ".exe" : ""}`
  // Without these, the program would read a .env file from whatever folder it is started in.
  const isolated = ["--no-compile-autoload-dotenv", "--no-compile-autoload-bunfig"]
  const platform = triple === host ? [] : [`--target=${target}`]
  await $`bun compile --production ${isolated} ${platform} --outfile=src-tauri/binaries/${name} src/sidecar.ts`
}
