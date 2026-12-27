#!/usr/bin/env bun
/** EXP-0008: install and check time of one workspace as apps are added to it. */

import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type Variant, runExperiment } from "./experiment.ts"
import { ROOT, save, timeCommand } from "./save.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 12)
const SEED = Number(process.env.LAB_SEED ?? 20261227)
const SIZES = [1, 4, 8]
const CLI = join(ROOT, "packages/cli/src/bin.ts")

const work = await mkdtemp(join(tmpdir(), "bunny-exp-0008-"))
const bun = process.execPath

/** Each app comes from the `production` template, with its own copy of the components. */
async function workspace(apps: number): Promise<string> {
  const cwd = join(work, `apps-${apps}`)
  const root = {
    private: true,
    workspaces: ["apps/*"],
    scripts: { check: "bun run --filter='*' typecheck" },
  }
  await Bun.write(join(cwd, "package.json"), JSON.stringify(root))
  for (let i = 0; i < apps; i++) {
    const app = join(cwd, "apps", `app-${i}`)
    await timeCommand([bun, CLI, "init", "production", "--dir", app, "--no-install"], cwd)
    const path = join(app, "package.json")
    const manifest = (await Bun.file(path).json()) as {
      name: string
      devDependencies: Record<string, string>
    }
    manifest.name = `app-${i}`
    delete manifest.devDependencies["@bunnyts/cli"]
    await Bun.write(path, JSON.stringify(manifest))
  }
  await timeCommand([bun, "install"], cwd)
  return cwd
}

try {
  const installs: Variant[] = []
  const checks: Variant[] = []
  for (const size of SIZES) {
    const cwd = await workspace(size)
    installs.push({
      id: `apps-${size}`,
      description: `bun install with ${size} app(s), a lockfile, and a warm cache`,
      trial: async () => {
        await rm(join(cwd, "node_modules"), { recursive: true, force: true, maxRetries: 10 })
        return timeCommand([bun, "install", "--frozen-lockfile"], cwd)
      },
    })
    checks.push({
      id: `apps-${size}`,
      description: `bun check in each of ${size} app(s), run together`,
      trial: () => timeCommand([bun, "run", "check"], cwd),
    })
  }
  const common = {
    unit: "ms",
    baseline: "apps-1",
    blocks: BLOCKS,
    warmupTrials: 1,
    seed: SEED,
    parameters: { template: "production" },
  }
  await save(
    await runExperiment({
      ...common,
      id: "EXP-0008-install",
      title: "Install time of a workspace as apps are added",
      hypothesis: "Going from 1 app to 8 takes less than twice as long to install.",
      variants: installs,
    }),
  )
  await save(
    await runExperiment({
      ...common,
      id: "EXP-0008-check",
      title: "Type-check time of a workspace as apps are added",
      hypothesis: "Going from 1 app to 8 takes less than twice as long to check.",
      variants: checks,
    }),
  )
} finally {
  await rm(work, { recursive: true, force: true, maxRetries: 10 })
}
