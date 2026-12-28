/** Commands, flags, and templates that the docs show must exist in the CLI. */

import { expect, test } from "bun:test"
import { join, resolve } from "node:path"
import { EXAMPLE_TEMPLATES, TEMPLATES } from "../../packages/cli/src/templates.ts"

const ROOT = resolve(import.meta.dir, "../..")
const SOURCES = [
  "README.md",
  "docs/{getting-started,registry,testing,releasing}.md",
  "packages/*/README.md",
  "packages/cli/registry-sources/**/*.md",
  "apps/examples/*/README.md",
  "apps/website/content/docs/**/*.mdx",
]
const GLOBAL_FLAGS = [
  "-C",
  "--cwd",
  "-y",
  "--yes",
  "-q",
  "--quiet",
  "--json",
  "--no-color",
  "-h",
  "--help",
]
const templates = new Set(Object.keys({ ...TEMPLATES, ...EXAMPLE_TEMPLATES }))

/** Command name to its flags, from the record that `bun run api:update` writes. */
async function cliFlags(): Promise<Map<string, Set<string>>> {
  const flags = new Map<string, Set<string>>()
  const record = await Bun.file(join(ROOT, "docs/api/cli.txt")).text()
  for (const line of record.split("# bunny.config.json")[0]!.split("\n")) {
    const command = /^([a-z]+)[ :]/.exec(line)?.[1]
    if (!command) continue
    const known = flags.get(command) ?? new Set(GLOBAL_FLAGS)
    flags.set(command, known)
    if (line.startsWith(`${command} `)) {
      for (const [flag] of line.matchAll(/(?<=[ ,/])--?[a-zA-Z][\w-]*/g)) known.add(flag)
    }
  }
  flags.set("search", flags.get("list")!)
  return flags
}

/** Each line of a shell example, without its comment. */
function shellLines(text: string): string[] {
  const blocks = text.replaceAll("\r\n", "\n").matchAll(/^ *```(?:bash|sh)\b.*\n([\s\S]*?)^ *```/gm)
  return [...blocks].flatMap((b) => b[1]!.split("\n")).map((l) => l.replace(/(^|\s)#.*/, "").trim())
}

test("the docs only show commands, flags, and templates that exist", async () => {
  const commands = await cliFlags()
  const problems: string[] = []
  let checked = 0
  for (const pattern of SOURCES) {
    for await (const file of new Bun.Glob(pattern).scan({ cwd: ROOT })) {
      if (file.includes("node_modules")) continue
      for (const line of shellLines(await Bun.file(join(ROOT, file)).text())) {
        const report = (what: string) => problems.push(`${file}: ${what} in "${line}"`)
        const run = /^(?:bunx (?:bunny|@bunnyts\/cli)|bun x bunny|bunny) (.+)$/.exec(line)
        const create = /^bun create bunny(?:ts)? (.+)$/.exec(line)
        const words = (run ?? create)?.[1]!.split(/\s+/)
        if (!words) continue
        checked++
        const command = run ? words.shift()! : "init"
        if (command.startsWith("-")) continue
        const known = commands.get(command)
        if (!known) {
          report(`unknown command ${command}`)
          continue
        }
        for (const word of words) {
          const flag = word.split("=")[0]!
          if (flag.startsWith("-") && !known.has(flag)) report(`unknown flag ${flag}`)
        }
        const at = words.findIndex((w) => w === "--template" || w === "-t")
        const template = at >= 0 ? words[at + 1] : run && command === "init" ? words[0] : undefined
        if (template && !template.startsWith("-") && !templates.has(template))
          report(`unknown template ${template}`)
      }
    }
  }
  expect(problems).toEqual([])
  expect(checked).toBeGreaterThan(100)
})

test("the scaffolder's page lists every template", async () => {
  const page = await Bun.file(
    join(ROOT, "apps/website/content/docs/packages/create-bunnyts.mdx"),
  ).text()
  const listed = [...page.matchAll(/^\| `([\w-]+)`/gm)].map((m) => m[1]!)
  expect(listed.sort()).toEqual([...templates].sort())
})
