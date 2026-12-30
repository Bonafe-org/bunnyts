#!/usr/bin/env bun
/**
 * Bundles the docs playground's worker (core, a few packages, the TypeScript transform) into
 * one browser script: `apps/website/public/playground-runtime.js`.
 *
 * Run by the root `postinstall` and the website's `vercel-build`; run it again by hand
 * (`bun run --cwd apps/website build:playground`) after changing a bundled package.
 */
import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"

const WEBSITE = join(import.meta.dir, "..", "apps", "website")
export const PLAYGROUND_RUNTIME_PATH = join(WEBSITE, "public", "playground-runtime.js")

export async function buildPlaygroundRuntime(outfile = PLAYGROUND_RUNTIME_PATH): Promise<number> {
  const result = await Bun.build({
    entrypoints: [join(WEBSITE, "playground", "worker.ts")],
    target: "browser",
    format: "iife",
    minify: true,
    plugins: [
      {
        name: "playground-shims",
        setup(build) {
          build.onResolve({ filter: /^node:async_hooks$/ }, () => ({
            path: join(WEBSITE, "playground", "shims", "async-hooks.ts"),
          }))
        },
      },
    ],
  })
  const [output] = result.outputs
  if (!result.success || !output) {
    throw new AggregateError(result.logs, "The playground runtime did not build.")
  }
  const code = await output.text()
  // A Node built-in left in the bundle would fail in the browser at load, far from its cause.
  const leaked = /from\s*"node:[a-z_/]+"|require\("node:[a-z_/]+"\)/.exec(code)
  if (leaked) throw new Error(`The playground runtime still imports ${leaked[0]}.`)

  await mkdir(dirname(outfile), { recursive: true })
  await Bun.write(outfile, code)
  return code.length
}

if (import.meta.main) {
  const bytes = await buildPlaygroundRuntime()
  console.log(`wrote apps/website/public/playground-runtime.js (${Math.round(bytes / 1024)} KB)`)
}
