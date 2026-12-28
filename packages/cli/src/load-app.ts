/**
 * Load a built BunnyApp from a source path.
 *
 * Before importing we set `BUNNY_SKIP_LISTEN=1` so user modules that call
 * `.listen()` on their default export don't actually boot a socket during
 * CLI introspection. The chain still runs through `.build()` so everything
 * downstream (openapi, routes, mcp, bench) works.
 *
 * The user module can export any of:
 *   - a `Bunny` instance (preferred — lowered via `.build()`)
 *   - a `BunnyApp` (the legacy `app({...})` shape)
 *   - a `default` or named `app` export of either shape
 *
 * We deliberately duck-type rather than `import { Bunny }` so the CLI has
 * no hard runtime dependency on `@bunnyts/core` — the user's local copy
 * lives at `<baseDir>/core/` and is reached via tsconfig path resolution
 * from their entry file.
 */

import { resolve } from "node:path"
import type { SchemaConverter } from "@bunnyts/openapi"
import { readConfig } from "./config/index.ts"

/**
 * Type-only stand-in. The real shape comes from the user's `@bunnyts/core`.
 * We keep the import as `import type` so it's erased by Bun at runtime.
 */
import type { BunnyApp } from "@bunnyts/core"

interface DuckBunny {
  build(): BunnyApp
}

function isDuckBunny(x: unknown): x is DuckBunny {
  return (
    typeof x === "object" &&
    x !== null &&
    "build" in x &&
    typeof (x as { build: unknown }).build === "function"
  )
}

function isDuckBunnyApp(x: unknown): x is BunnyApp {
  return (
    typeof x === "object" &&
    x !== null &&
    "fetch" in x &&
    typeof (x as { fetch: unknown }).fetch === "function" &&
    "routeList" in x &&
    Array.isArray((x as { routeList: unknown }).routeList)
  )
}

export async function loadApp(entry: string): Promise<BunnyApp | null> {
  // Only for the import: left set, it reaches the `bun test` child and turns its `.listen()` off.
  const previous = process.env.BUNNY_SKIP_LISTEN
  process.env.BUNNY_SKIP_LISTEN = "1"
  let mod: { default?: unknown; app?: unknown }
  try {
    mod = (await import(entry)) as { default?: unknown; app?: unknown }
  } finally {
    if (previous === undefined) delete process.env.BUNNY_SKIP_LISTEN
    else process.env.BUNNY_SKIP_LISTEN = previous
  }
  const raw = mod.default ?? mod.app ?? null
  if (raw === null) return null
  if (isDuckBunny(raw)) return raw.build()
  if (isDuckBunnyApp(raw)) return raw
  return null
}

function resolveFromCwd(spec: string): string | null {
  if (typeof Bun === "undefined") return null
  try {
    return Bun.resolveSync(spec, process.cwd())
  } catch {
    return null
  }
}

/**
 * Resolve a BunnyTS component module from the user's local install (preferred)
 * or fall back to a workspace-resolved import (monorepo dev case).
 *
 * `name` is a registry component name (`"core"`, `"openapi"`, `"mcp"`, `"client"`, …).
 * Optional `subpath` targets a nested entry point (e.g. `"codegen"` or `"fuzz"`).
 *
 * Resolution order:
 *   1. `<cwd>/<baseDir>/<name>/<subpath || "index">.ts`  (user's installed copy)
 *   2. `@bunnyts/<name>(/<subpath>)?` from `<cwd>`         (the project's own dependency or alias)
 *   3. `@bunnyts/<name>(/<subpath>)?` from the CLI         (workspace dev)
 *
 * Returns `null` if none work.
 */
export async function loadComponentModule<T>(name: string, subpath?: string): Promise<T | null> {
  const config = await readConfig()
  const cleanSub = subpath?.replace(/^\/+/, "")
  const localFile = cleanSub ? `${cleanSub}.ts` : "index.ts"
  const pkgSpec = cleanSub ? `@bunnyts/${name}/${cleanSub}` : `@bunnyts/${name}`
  const local = resolve(process.cwd(), config.baseDir, name, localFile)
  for (const spec of [local, resolveFromCwd(pkgSpec), pkgSpec]) {
    if (spec === null) continue
    try {
      return (await import(spec)) as T
    } catch {
      // try next
    }
  }
  return null
}

const CONVERTERS = [
  ["openapi-valibot", "valibotConverter"],
  ["openapi-zod", "zodConverter"],
  ["openapi-arktype", "arktypeConverter"],
] as const

/** Use whichever `openapi-*` converters the project has installed. */
export async function loadInstalledConverters(): Promise<SchemaConverter[]> {
  const found: SchemaConverter[] = []
  for (const [component, exportName] of CONVERTERS) {
    const m = await loadComponentModule<Record<string, SchemaConverter | undefined>>(component)
    const converter = m?.[exportName]
    if (converter !== undefined) found.push(converter)
  }
  return found
}
