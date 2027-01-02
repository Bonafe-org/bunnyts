/** Small projects in temporary folders, and shortcuts to the parts under test. */
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { findFunctions } from "../src/analysis/functions.ts"
import { Project } from "../src/analysis/project.ts"
import type { Rule } from "../src/rules/rule.ts"
import { applyEdits } from "../src/variants/edits.ts"

export interface TemporaryProject extends AsyncDisposable {
  readonly root: string
  read(path: string): Promise<string>
  write(path: string, text: string): Promise<void>
}

export async function temporaryProject(
  files: Readonly<Record<string, string>>,
): Promise<TemporaryProject> {
  const root = await realpath(await mkdtemp(join(tmpdir(), "akasha-")))
  const write = async (path: string, text: string): Promise<void> => {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await Bun.write(join(root, path), text)
  }
  for (const [path, text] of Object.entries(files)) await write(path, text)
  return {
    root,
    write,
    read: (path) => Bun.file(join(root, path)).text(),
    [Symbol.asyncDispose]: () =>
      rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }),
  }
}

export interface Rewrite {
  readonly form: string
  readonly text: string
  readonly errors: readonly string[]
}

/** Everything `rule` makes of the function `f` in `text`. */
export async function rewrites(rule: Rule, text: string, extension = "ts"): Promise<Rewrite[]> {
  await using project = await temporaryProject({ [`f.${extension}`]: text })
  const file = join(project.root, `f.${extension}`)
  const program = new Project([file])
  const source = program.source(file)
  const fn = findFunctions(source).find((found) => found.name === "f")
  if (fn === undefined) throw new Error("the text has no function f")
  return rule
    .find({ source, checker: program.checker, fn: fn.node, declared: new Map() })
    .flatMap((match) =>
      match.forms.map((form) => {
        const rewritten = applyEdits(text, form.edits)!
        const errors = program.withText(file, rewritten, () => program.errors(file))
        return { form: form.id, text: rewritten, errors }
      }),
    )
}
