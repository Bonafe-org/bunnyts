#!/usr/bin/env bun
/** EXP-0006: what the BunnyTS lint rules add to `bun lint`, with type-aware rules for scale. */

import { cp, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { lintBunfig } from "../../packages/cli/src/config/index.ts"
import { runExperiment } from "./experiment.ts"
import { ROOT, save, timeCommand } from "./save.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 20)
const SEED = Number(process.env.LAB_SEED ?? 20261227)

const work = await mkdtemp(join(tmpdir(), "bunny-exp-0006-"))

/** The same files with another `bunfig.toml`. This repository's packages are the source. */
async function project(name: string, bunfig: string): Promise<string> {
  const cwd = join(work, name)
  for (const pkg of ["core", "cli", "client", "session", "log", "openapi"]) {
    await cp(join(ROOT, "packages", pkg, "src"), join(cwd, "src", pkg), {
      recursive: true,
      filter: (path) => !/snapshot\.ts$/.test(path),
    })
  }
  await cp(join(ROOT, "packages/lint/src"), join(cwd, "src/bunny/lint"), { recursive: true })
  await Bun.write(join(cwd, "bunfig.toml"), bunfig)
  await Bun.write(join(cwd, "package.json"), `{"private":true}`)
  await Bun.write(
    join(cwd, "tsconfig.json"),
    await Bun.file(join(ROOT, "tsconfig.base.json")).text(),
  )
  return cwd
}

try {
  const plain = await project("plain", `[lint]\nignorePatterns = ["src/bunny"]\n`)
  const plugin = await project("plugin", lintBunfig("src/bunny"))
  const files = [...new Bun.Glob("src/**/*.ts").scanSync(plain)].filter((f) => !f.includes("bunny"))
  // Findings are expected in some of these files, and end the command with 1.
  const lint = (cwd: string, ...flags: string[]) =>
    timeCommand([process.execPath, "lint", "--no-script", "--quiet", ...flags, "."], cwd, [0, 1])
  await save(
    await runExperiment({
      id: "EXP-0006",
      title: "Time to lint with and without the BunnyTS rules",
      hypothesis: "The five BunnyTS rules add less than 200 ms to bun lint on this many files.",
      unit: "ms",
      baseline: "plain",
      variants: [
        { id: "plain", description: "bun lint", trial: () => lint(plain) },
        { id: "bunny", description: "bun lint with the BunnyTS rules", trial: () => lint(plugin) },
        {
          id: "type-aware",
          description: "bun lint --type-aware, without the BunnyTS rules",
          trial: () => lint(plain, "--type-aware"),
        },
      ],
      blocks: BLOCKS,
      warmupTrials: 2,
      seed: SEED,
      parameters: { files: files.length },
    }),
  )
} finally {
  await rm(work, { recursive: true, force: true, maxRetries: 10 })
}
