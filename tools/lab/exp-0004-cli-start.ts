#!/usr/bin/env bun
/** EXP-0004: how long the CLI takes, from starting the process to its exit. */

import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type Variant, runExperiment } from "./experiment.ts"
import { ROOT, save, timeCommand } from "./save.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 20)
const SEED = Number(process.env.LAB_SEED ?? 20261227)
/** The published package is this source, not a bundle. */
const CLI = join(ROOT, "packages/cli/src/bin.ts")

const work = await mkdtemp(join(tmpdir(), "bunny-exp-0004-"))
const app = join(work, "app")
const bun = process.execPath

try {
  await timeCommand([bun, CLI, "init", "minimal", "--dir", app, "--no-install"], work)
  const manifest = join(app, "package.json")
  const pkg = (await Bun.file(manifest).json()) as { devDependencies: Record<string, string> }
  delete pkg.devDependencies["@bunnyts/cli"]
  await Bun.write(manifest, `${JSON.stringify(pkg, null, 2)}\n`)
  await timeCommand([bun, "install"], app)
  await Bun.write(join(work, "empty.ts"), "")

  const command = (id: string, description: string, args: readonly string[]): Variant => ({
    id,
    description,
    trial: () => timeCommand([bun, ...args], app),
  })
  await save(
    await runExperiment({
      id: "EXP-0004",
      title: "Time to run the CLI in a new minimal project",
      hypothesis: "bunny --version takes under 50 ms more than an empty Bun script.",
      unit: "ms",
      baseline: "empty",
      variants: [
        command("empty", "bun on an empty file", [join(work, "empty.ts")]),
        command("version", "bunny --version", [CLI, "--version"]),
        command("doctor", "bunny doctor --offline", [CLI, "doctor", "--offline"]),
        command("check", "bunny check", [CLI, "check"]),
      ],
      blocks: BLOCKS,
      warmupTrials: 2,
      seed: SEED,
      parameters: { template: "minimal" },
    }),
  )
} finally {
  await rm(work, { recursive: true, force: true, maxRetries: 10 })
}
