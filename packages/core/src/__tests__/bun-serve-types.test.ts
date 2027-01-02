/**
 * Core is copied into projects that keep TypeScript's default `exactOptionalPropertyTypes: false`,
 * so it has to type-check there too, not only with this repository's stricter setting.
 */
import { expect, test } from "bun:test"
import { join } from "node:path"

const root = join(import.meta.dir, "../../../..")
const tsc = join(root, "node_modules/typescript/bin/tsc")
const coreConfig = join(root, "packages/core/tsconfig.json")

test("core type-checks without exactOptionalPropertyTypes", () => {
  const run = Bun.spawnSync(
    [process.execPath, tsc, "-p", coreConfig, "--exactOptionalPropertyTypes", "false", "--noEmit"],
    { cwd: root },
  )
  expect(`${run.stdout}${run.stderr}`.trim()).toBe("")
  expect(run.exitCode).toBe(0)
}, 120_000)
