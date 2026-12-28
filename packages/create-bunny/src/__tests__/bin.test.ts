import { afterAll, beforeAll, expect, test } from "bun:test"
import { chmod, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { VERSION } from "../index.ts"

const BIN = join(import.meta.dir, "..", "..", "bin", "create-bunny.js")
let dir = ""
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "create-bunny-"))
  // Stands in for `bunx`: prints its arguments and exits with $FAKE_EXIT.
  const script = join(dir, "fake.ts")
  await Bun.write(
    script,
    "for (const a of process.argv.slice(2)) console.log(a)\nprocess.exit(Number(process.env.FAKE_EXIT ?? 0))\n",
  )
  if (process.platform === "win32") {
    await Bun.write(join(dir, "bunx.cmd"), `@"${process.execPath}" "${script}" %*\r\n`)
    return
  }
  await Bun.write(join(dir, "bunx"), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`)
  await chmod(join(dir, "bunx"), 0o755)
})
afterAll(() => rm(dir, { recursive: true, force: true }))

async function run(args: string[], env: Record<string, string> = {}) {
  const proc = Bun.spawn([process.execPath, BIN, ...args], {
    env: { ...process.env, ...env, PATH: dir + delimiter + process.env.PATH },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "inherit",
  })
  const [out, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited])
  return { args: out.trimEnd().split(/\r?\n/), code }
}

test("hands every argument to create-bunnyts of the same version", async () => {
  const args = ["my-app", "--template", "api", "--add=cors,csp", "--yes"]
  expect(await run(args)).toEqual({ args: [`create-bunnyts@${VERSION}`, ...args], code: 0 })
})

test("exits with the code of create-bunnyts", async () => {
  expect((await run(["my-app"], { FAKE_EXIT: "3" })).code).toBe(3)
})
