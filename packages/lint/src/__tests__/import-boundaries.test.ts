/** `bunny/import-boundaries` through the real `bun lint`, on a small two-app project. */

import { afterAll, beforeAll, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, join, resolve } from "node:path"

const PLUGIN = resolve(import.meta.dir, "../index.ts").replaceAll("\\", "/")

const CONFIG = `[lint]
plugins = ["${PLUGIN}"]

[lint.rules]
"@typescript-eslint/*" = "off"
`

/** Files under `web/` or `core/`. The name says whether the import must be reported. */
const FILES: Readonly<Record<string, string>> = {
  "web/bad-value.ts": `import { db } from "../api/db.ts"\nexport default db`,
  "web/bad-side-effect.ts": `import "../api/db.ts"`,
  "web/bad-export.ts": `export { db } from "../api/db.ts"`,
  "web/bad-star.ts": `export * from "../api/db.ts"`,
  "web/bad-dynamic.ts": `export const load = () => import("../api/db.ts")`,
  "web/bad-require.ts": `export const db = require("../api/db.ts")`,
  "web/bad-mixed.ts": `import { type Db, db } from "../api/db.ts"\nexport const x: Db = db`,
  "web/ok-type.ts": `import type { Db } from "../api/db.ts"\nexport type X = Db`,
  "web/ok-inline-type.ts": `import { type Db } from "../api/db.ts"\nexport type X = Db`,
  "web/ok-import-type.ts": `export type X = import("../api/db.ts").Db`,
  "web/ok-exception.ts": `export { schema } from "../api/contracts.ts"`,
  "web/ok-similar.ts": `import { x } from "../api-docs/x.ts"\nexport default x`,
  "api/ok-inside.ts": `import { db } from "./db.ts"\nexport default db`,
  "core/bad-package.ts": `import get from "lodash/get"\nexport default get`,
  "core/bad-scope.ts": `import type { Log } from "@acme/log/types"\nexport type X = Log`,
  "core/ok-package.ts": `import get from "lodash-es"\nexport default get`,
  "core/ok.test.ts": `import get from "lodash"\nexport default get`,
}

const reported = new Map<string, readonly { ruleId: string; message: string }[]>()
let root = ""

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "bunny-boundaries-"))
  const options = {
    boundaries: [
      {
        from: "web/**",
        deny: "api/**",
        allow: "api/contracts.ts",
        allowTypes: true,
        reason: "The API stays out of the bundle.",
      },
      { from: "core/**", deny: ["lodash", "@acme/*"], except: "**/*.test.ts" },
    ],
  }
  const rule = `"bunny/import-boundaries" = ["error", { boundaries = [${options.boundaries
    .map(
      (b) =>
        `{ ${Object.entries(b)
          .map(([key, value]) => `${key} = ${JSON.stringify(value)}`)
          .join(", ")} }`,
    )
    .join(", ")}] }]\n`
  await Bun.write(join(root, "bunfig.toml"), CONFIG + rule)
  await Bun.write(join(root, "package.json"), `{"private":true}`)
  for (const [path, source] of Object.entries(FILES))
    await Bun.write(join(root, path), `${source}\n`)
  const { stdout, stderr } = Bun.spawnSync(
    [process.execPath, "lint", "--no-script", "-f", "json", "."],
    { cwd: root },
  )
  let files: { filePath: string; messages: { ruleId: string; message: string }[] }[]
  try {
    files = JSON.parse(stdout.toString())
  } catch {
    throw new Error(`${stdout}${stderr}`)
  }
  for (const { filePath, messages } of files) reported.set(basename(filePath), messages)
})
afterAll(() => rm(root, { recursive: true, force: true }))

for (const path of Object.keys(FILES)) {
  test(path, () => {
    const found = reported
      .get(basename(path))
      ?.filter((m) => m.ruleId === "bunny/import-boundaries")
    expect(found).toHaveLength(basename(path).startsWith("bad") ? 1 : 0)
  })
}

test("the message names both sides and the reason", () => {
  expect(reported.get("bad-value.ts")?.[0]?.message).toBe(
    "web/bad-value.ts may not import api/db.ts. The API stays out of the bundle.",
  )
})
