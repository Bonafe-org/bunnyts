/** `bunny add --template` and `bunny init next`, run as a user would. */

import { afterAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { mergePackageJson } from "../scaffold.ts"
import { EXAMPLE_TEMPLATES, TEMPLATES, loadTemplate } from "../templates.ts"

const CLI = join(import.meta.dir, "../bin.ts")
const root = await mkdtemp(join(tmpdir(), "bunny-template-"))
afterAll(() => rm(root, { recursive: true, force: true }))

// Nothing listens here, so the CLI uses its own copy of the registry and not the live site.
const env = { ...process.env, BUNNY_REGISTRY_URL: "http://127.0.0.1:9" }

function bunny(cwd: string, ...args: string[]) {
  const { exitCode, stdout } = Bun.spawnSync([process.execPath, CLI, ...args], { cwd, env })
  return { exitCode, stdout: stdout.toString() }
}

async function project(name: string): Promise<string> {
  const dir = join(root, name)
  await mkdir(dir)
  expect(bunny(dir, "init", "minimal", "--no-install", "--json").exitCode).toBe(0)
  return dir
}

const read = (dir: string, file: string) => Bun.file(join(dir, file)).text()

describe("bunny add --template", () => {
  test("adds the layout, keeps what the project has, and changes nothing the second time", async () => {
    const dir = await project("existing")
    const app = await read(dir, "src/app.ts")
    const added = JSON.parse(bunny(dir, "add", "--template", "next", "--offline", "--json").stdout)
    expect(added.template.written).toContain("web/app/page.tsx")
    expect(added.template.kept).toContain("src/app.ts")
    expect(added.template.keptScripts).toContain("dev")
    expect(await read(dir, "src/app.ts")).toBe(app)
    expect(JSON.parse(await read(dir, "package.json"))).toMatchObject({
      name: "existing",
      workspaces: ["web"],
      dependencies: { valibot: expect.any(String) },
    })

    const again = JSON.parse(bunny(dir, "add", "--template", "next", "--offline", "--json").stdout)
    expect(again.template.written).toEqual([])
  })

  test("--dry-run writes nothing", async () => {
    const dir = await project("dry")
    const before = await read(dir, "package.json")
    const { exitCode } = bunny(dir, "add", "--template", "next", "--offline", "--dry-run")
    expect(exitCode).toBe(0)
    expect(await read(dir, "package.json")).toBe(before)
    expect(await Bun.file(join(dir, "web/package.json")).exists()).toBe(false)
  })

  test("an unknown template is an error that lists the known ones", async () => {
    const dir = await project("unknown")
    const { exitCode, stdout } = bunny(dir, "add", "--template", "nope", "--json")
    expect(exitCode).toBe(2)
    expect(JSON.parse(stdout).available).toEqual(Object.keys(EXAMPLE_TEMPLATES))
  })
})

test("bunny init next follows a custom alias and folder", async () => {
  const dir = join(root, "custom")
  await mkdir(dir)
  const args = ["--alias", "@api", "--base-dir", "src/vendor", "--no-install", "--json"]
  expect(bunny(dir, "init", "next", ...args).exitCode).toBe(0)
  expect(await read(dir, "web/lib/api/server.ts")).toContain(`from "@api/client"`)
  expect(await read(dir, "web/tsconfig.json")).toContain(`"@api/*": ["../src/vendor/*"`)
  expect(await read(dir, ".env.local")).toMatch(/^SESSION_SECRET=[0-9a-f]{64}$/m)
})

test.each(Object.keys(EXAMPLE_TEMPLATES))(
  "%s embeds no generated or private file",
  async (name) => {
    const files = Object.keys((await loadTemplate(name))!.files)
    expect(
      files.filter((f) => /node_modules|\.next\/|\.env|src\/bunny|tsbuildinfo/.test(f)),
    ).toEqual([])
  },
)

test("mergePackageJson never replaces what the project defines", () => {
  const mine = `{"scripts":{"dev":"mine"},"dependencies":{"a":"1"},"workspaces":["x"]}`
  const theirs = `{"scripts":{"dev":"theirs","routes":"r"},"dependencies":{"a":"2","b":"2"},"workspaces":["web"]}`
  const { merged, keptScripts } = mergePackageJson(mine, theirs)
  expect(keptScripts).toEqual(["dev"])
  expect(JSON.parse(merged)).toEqual({
    scripts: { dev: "mine", routes: "r" },
    dependencies: { a: "1", b: "2" },
    workspaces: ["x", "web"],
  })
})

test.each([...Object.keys(TEMPLATES), ...Object.keys(EXAMPLE_TEMPLATES)])(
  "%s: no script runs another one by accident",
  async (name) => {
    const template = await loadTemplate(name)
    const { scripts } = JSON.parse(template?.files["package.json"] ?? "") as {
      scripts: Record<string, string>
    }
    // `bun check` runs the project's own `check` script when there is one, not the type checker.
    for (const [, tool = ""] of Object.values(scripts)
      .join("\n")
      .matchAll(/\bbun (check|lint|fmt)\b(?! --no-script)/g)) {
      expect(Object.keys(scripts)).not.toContain(tool)
    }
  },
)
