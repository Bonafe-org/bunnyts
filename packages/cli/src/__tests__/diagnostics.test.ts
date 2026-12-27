/** The dependency, type, lint, and environment checks of `bunny doctor`. */

import { afterAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { lintBunfig } from "../config/index.ts"
import {
  checkEnvSchema,
  checkInference,
  checkLintSetup,
  checkPeerVersions,
  lockedVersions,
} from "../diagnostics.ts"

const root = await mkdtemp(join(tmpdir(), "bunny-doctor-"))
afterAll(() => rm(root, { recursive: true, force: true }))

async function project(name: string, files: Readonly<Record<string, string>>): Promise<string> {
  const cwd = join(root, name)
  await Promise.all(Object.entries(files).map(([path, text]) => Bun.write(join(cwd, path), text)))
  return cwd
}

const LOCK = `{
  "lockfileVersion": 1,
  "packages": {
    "effect": ["effect@4.2.1", "", {}, "sha512-a"],
    "@acme/x": ["@acme/x@1.0.0", "", {}, "sha512-b"],
    "@acme/x/effect": ["effect@3.9.0", "", {}, "sha512-c"], // trailing commas are allowed
  },
}`

describe("peer versions", () => {
  test("finds each version in bun.lock", () => {
    expect(lockedVersions(LOCK, "effect")).toEqual(["3.9.0", "4.2.1"])
    expect(lockedVersions(LOCK, "@acme/x")).toEqual(["1.0.0"])
    expect(lockedVersions(LOCK, "x")).toEqual([])
  })

  test("reports a wrong version, a duplicate, and an open range", async () => {
    const cwd = await project("peers", {
      "bun.lock": LOCK,
      "node_modules/effect/package.json": `{"version":"3.9.0"}`,
    })
    const peers = new Map([["effect", ">=4.0.0"]])
    const checks = await checkPeerVersions(cwd, peers, { effect: "latest" })
    expect(checks.map((c) => [c.id, c.status])).toEqual([
      ["peer-version", "fail"],
      ["peer-duplicate", "warn"],
      ["peer-unpinned", "warn"],
    ])
  })

  test("says nothing about one matching version in a closed range", async () => {
    const cwd = await project("peers-ok", {
      "node_modules/effect/package.json": `{"version":"4.2.1"}`,
    })
    const peers = new Map([["effect", ">=4.0.0"]])
    expect(await checkPeerVersions(cwd, peers, { effect: "^4.2.0" })).toEqual([])
  })
})

describe("type inference", () => {
  test.each([
    [{ compilerOptions: {} }, 1],
    [{ compilerOptions: { strict: false } }, 1],
    [{ compilerOptions: { strict: true, strictNullChecks: false } }, 1],
    [{ compilerOptions: { strict: true, moduleResolution: "Node" } }, 1],
    [{ compilerOptions: { strict: true, moduleResolution: "bundler" } }, 0],
    [{ extends: "./base.json", compilerOptions: {} }, 0],
    [{ extends: "./base.json", compilerOptions: { strict: false } }, 1],
  ])("%j", (config, count) => {
    expect(checkInference(config)).toHaveLength(count)
  })
})

describe("lint setup", () => {
  const status = async (name: string, bunfig?: string) => {
    const cwd = await project(name, { "x.txt": "", ...(bunfig && { "bunfig.toml": bunfig }) })
    return await checkLintSetup(cwd, "src/bunny")
  }
  test("passes on the bunfig that init writes", async () => {
    expect((await status("lint-ok", lintBunfig("src/bunny"))).status).toBe("pass")
  })
  test("warns when the plugin isn't loaded or a rule isn't mentioned", async () => {
    expect((await status("lint-none")).status).toBe("warn")
    const partial = lintBunfig("src/bunny").replace(`"bunny/client-ip" = "error"\n`, "")
    expect((await status("lint-partial", partial)).message).toContain("bunny/client-ip")
  })
  test("fails on a bunfig it can't read", async () => {
    expect((await status("lint-bad", "[lint\n")).status).toBe("fail")
  })
})

describe("env schema", () => {
  const variables = new Map([
    ["SESSION_SECRET", "session"],
    ["CLERK_SECRET_KEY", "clerk"],
  ])
  test("names what the schema leaves out, and the component that reads it", async () => {
    const cwd = await project("env", {
      "src/app.ts": `new Bunny().use(defineEnv({ schema: v.object({ SESSION_SECRET: v.string() }) }))`,
      "src/bunny/clerk/index.ts": `process.env.CLERK_SECRET_KEY`,
    })
    const [check] = await checkEnvSchema(cwd, "src/bunny", variables)
    expect(check?.message).toContain("CLERK_SECRET_KEY (clerk)")
    expect(check?.message).not.toContain("SESSION_SECRET")
  })
  test("stays quiet in an app without a schema", async () => {
    const cwd = await project("env-none", { "src/app.ts": "export default new Bunny()" })
    expect(await checkEnvSchema(cwd, "src/bunny", variables)).toEqual([])
  })
})
