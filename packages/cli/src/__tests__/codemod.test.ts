/** `bunny codemod`: the source rule on a corpus, then the command on a whole project. */

import { afterAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { CORPUS } from "../../../../tools/lab/codemod/corpus.ts"
import { applyEdits, transformSources } from "../codemods/edits.ts"

const CLI = join(import.meta.dir, "../bin.ts")
const RULE = fileURLToPath(new URL("../codemods/hyper-to-bunny/rule.ts", import.meta.url))
const root = await mkdtemp(join(tmpdir(), "bunny-codemod-test-"))
afterAll(() => rm(root, { recursive: true, force: true }))

describe("hyper-to-bunny source rule", async () => {
  const run = (files: Record<string, string>, alias = ["@hyper", "@bunnyts"]) =>
    transformSources(new Map(Object.entries(files)), RULE, {
      alias,
      baseDir: ["src/hyper", "src/bunny"],
    })
  const inputs = Object.fromEntries(CORPUS.map((c, i) => [`src/${i}.tsx`, c.input]))
  const { changed, failed } = await run(inputs)

  test("reads every file of the corpus", () => expect(failed).toEqual([]))
  for (const [i, { name, input, expected }] of CORPUS.entries()) {
    test(name, () => expect(changed.get(`src/${i}.tsx`) ?? input).toBe(expected))
  }

  test("relative imports of the component folder, and mocks", async () => {
    const { changed } = await run({
      "test/a.test.ts": `import { Hyper } from "../src/hyper/core/index.ts"
mock.module("@hyper/hyper-extras", () => ({ Hyper }))
import { x } from "../src/hyperlink.ts"
`,
    })
    expect(changed.get("test/a.test.ts")).toBe(`import { Bunny } from "../src/bunny/core/index.ts"
mock.module("@bunnyts/bunny-extras", () => ({ Hyper: Bunny }))
import { x } from "../src/hyperlink.ts"
`)
  })

  test("a project's own alias stays", async () => {
    const { changed } = await run({ "a.ts": `import { Hyper } from "@api/core"\nnew Hyper()\n` }, [
      "@api",
      "@api",
    ])
    expect(changed.get("a.ts")).toBe(`import { Bunny } from "@api/core"\nnew Bunny()\n`)
  })

  test("a file that can't be parsed is reported and left alone", async () => {
    const { changed, failed } = await run({
      "bad.ts": `import { Hyper } from "@hyper/core"\nlet =`,
    })
    expect(changed.size).toBe(0)
    expect(failed).toMatchObject([{ path: "bad.ts", message: expect.stringContaining("line 2") }])
  })
})

test("applyEdits refuses edits that overlap", () => {
  expect(
    applyEdits("abc", [
      [0, 1, "x"],
      [0, 1, "x"],
      [2, 3, "z"],
    ]),
  ).toBe("xbz")
  expect(() =>
    applyEdits("abc", [
      [0, 2, "x"],
      [1, 3, "y"],
    ]),
  ).toThrow("overlap")
})

describe("bunny codemod hyper-to-bunny", () => {
  const FILES: Record<string, string> = {
    "hyper.config.json": `{"registryUrl":"https://hyperjs.ai","baseDir":"src/hyper","alias":"@hyper"}`,
    "hyper.lock.json": `{"components":{"core":{},"session":{}}}`,
    "package.json": `{
  "name": "hyper-shop",
  "scripts": { "dev": "hyper dev", "check": "tsc && hyper check", "seed": "bun hyper.ts" },
  "devDependencies": { "@usehyper/cli": "^1.4.0", "typescript": "5.9.2" }
}
`,
    "tsconfig.json": `{
  // Hyper's copied source.
  "compilerOptions": { "paths": { "@hyper/*": ["./src/hyper/*", "./src/hyper/*/index.ts"] } }
}
`,
    ".gitignore": "node_modules/\n.hyper/\n",
    "src/app.ts": `import { Hyper } from "@hyper/core"\nexport default new Hyper()\n`,
    "src/other.ts": `export const brand = "hyper"\n`,
    "src/hyper/core/index.ts": `export class Hyper {}\n`,
  }
  const bunny = (cwd: string, ...args: string[]) => {
    const { exitCode, stdout } = Bun.spawnSync([process.execPath, CLI, "codemod", ...args], { cwd })
    return { exitCode, stdout: stdout.toString() }
  }
  const git = (cwd: string, ...args: string[]) => {
    const identity = [
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.com",
      "-c",
      "core.autocrlf=false",
    ]
    const { success, stdout, stderr } = Bun.spawnSync(["git", ...identity, ...args], { cwd })
    if (!success) throw new Error(stderr.toString())
    return stdout.toString()
  }
  async function project(name: string): Promise<string> {
    const cwd = join(root, name)
    for (const [path, text] of Object.entries(FILES)) await Bun.write(join(cwd, path), text)
    git(cwd, "init", "-q")
    git(cwd, "add", "-A")
    git(cwd, "commit", "-qm", "before", "--no-verify")
    return cwd
  }
  const read = (cwd: string, path: string) => Bun.file(join(cwd, path)).text()

  test("--dry-run shows the changes and writes nothing", async () => {
    const cwd = await project("dry")
    const { exitCode, stdout } = bunny(cwd, "hyper-to-bunny", "--dry-run")
    expect(exitCode).toBe(0)
    expect(stdout).toContain("new Bunny()")
    expect(git(cwd, "status", "--porcelain")).toBe("")
  })

  test("moves a project, and a second run changes nothing", async () => {
    const cwd = await project("move")
    const first = bunny(cwd, "hyper-to-bunny", "--json")
    expect(first.exitCode).toBe(0)
    expect(JSON.parse(first.stdout).notes.join("\n")).toContain("bunny add core session --force")

    expect(await read(cwd, "src/app.ts")).toContain(`import { Bunny } from "@bunnyts/core"`)
    expect(await read(cwd, "src/other.ts")).toBe(FILES["src/other.ts"] ?? "")
    expect(await read(cwd, "src/bunny/core/index.ts")).toContain("class Hyper")
    expect(JSON.parse(await read(cwd, "bunny.config.json"))).toEqual({
      registryUrl: "https://bunnyts.bonafe.org",
      baseDir: "src/bunny",
      alias: "@bunnyts",
    })
    expect(await read(cwd, "tsconfig.json")).toContain(
      `"@bunnyts/*": ["./src/bunny/*", "./src/bunny/*/index.ts"]`,
    )
    expect(await read(cwd, ".gitignore")).toContain(".bunny/")
    expect(JSON.parse(await read(cwd, "package.json"))).toEqual({
      name: "hyper-shop",
      scripts: { dev: "bunny dev", check: "tsc && bunny check", seed: "bun hyper.ts" },
      devDependencies: { "@bunnyts/cli": expect.stringMatching(/^\^0\./), typescript: "5.9.2" },
    })

    git(cwd, "add", "-A")
    git(cwd, "commit", "-qm", "after", "--no-verify")
    const second = JSON.parse(bunny(cwd, "hyper-to-bunny", "--json").stdout)
    expect(second).toMatchObject({ changed: [], moves: [], notes: [] })
    expect(git(cwd, "status", "--porcelain")).toBe("")
  })

  test("refuses to run over uncommitted work", async () => {
    const cwd = await project("dirty")
    await Bun.write(join(cwd, "src/new.ts"), "export {}\n")
    expect(bunny(cwd, "hyper-to-bunny").exitCode).toBe(1)
    expect(await read(cwd, "src/app.ts")).toBe(FILES["src/app.ts"] ?? "")
    expect(bunny(cwd, "hyper-to-bunny", "--force").exitCode).toBe(0)
  })

  test("without a name it lists the codemods, and an unknown one is an error", () => {
    expect(bunny(root).stdout).toContain("hyper-to-bunny")
    expect(bunny(root, "nope").exitCode).toBe(2)
  })
})
