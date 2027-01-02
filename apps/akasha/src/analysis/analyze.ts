/** Reads files and reports their functions and what the rules could change. Nothing is executed. */
import { stat } from "node:fs/promises"
import ts from "typescript"
import {
  type Analysis,
  type FileAnalysis,
  type Opportunity,
  SCHEMA_VERSION,
} from "../contracts/index.ts"
import { sha256 } from "../hash.ts"
import type { RuleRegistry } from "../rules/registry.ts"
import { describeFunction, findFunctions, type FoundFunction } from "./functions.ts"
import { findSources, toProjectPath } from "./paths.ts"
import { Project } from "./project.ts"
import { isTypeScript } from "../rules/syntax.ts"

const MAX_FILES = 2000
const MAX_FILE_BYTES = 1024 * 1024

export const languageOf = (source: ts.SourceFile): "typescript" | "javascript" =>
  isTypeScript(source) ? "typescript" : "javascript"

export function findOpportunities(
  project: Project,
  source: ts.SourceFile,
  file: string,
  found: FoundFunction,
  rules: RuleRegistry,
): Opportunity[] {
  const language = languageOf(source)
  return rules
    .list()
    .filter((rule) => rule.languages.includes(language))
    .flatMap((rule) =>
      rule
        .find({ source, checker: project.checker, fn: found.node, declared: new Map() })
        .map((match) => ({
          ruleId: rule.id,
          category: rule.category,
          functionId: `${file}#${found.name}`,
          range: match.range,
          summary: match.summary,
          forms: match.forms.map((form) => form.id),
        })),
    )
}

export async function analyze(root: string, path: string, rules: RuleRegistry): Promise<Analysis> {
  const skipped: { file: string; reason: string }[] = []
  const paths: string[] = []
  for (const absolute of await findSources(root, path, MAX_FILES)) {
    const { size } = await stat(absolute)
    if (size <= MAX_FILE_BYTES) paths.push(absolute)
    else skipped.push({ file: toProjectPath(root, absolute), reason: "larger than 1 MiB" })
  }
  if (paths.length === 0) return { schemaVersion: SCHEMA_VERSION, files: [], skipped }

  const project = new Project(paths)
  const parsed = paths.map((absolute) => {
    const source = project.source(absolute)
    return { absolute, file: toProjectPath(root, absolute), source, found: findFunctions(source) }
  })
  const ids = new Map<ts.Node, string>()
  for (const { file, found } of parsed) {
    for (const f of found) {
      ids.set(f.node, `${file}#${f.name}`)
      // `const f = () => …` is known to the checker by its variable.
      if (ts.isVariableDeclaration(f.node.parent)) ids.set(f.node.parent, `${file}#${f.name}`)
    }
  }

  const files: FileAnalysis[] = []
  for (const { absolute, file, source, found } of parsed) {
    const [error] = project.syntaxErrors(absolute)
    if (error !== undefined) {
      skipped.push({ file, reason: error })
      continue
    }
    files.push({
      file,
      language: languageOf(source),
      sourceHash: sha256(source.text),
      functions: found.map((f) =>
        describeFunction(source, project.checker, file, f, (node) => ids.get(node)),
      ),
      opportunities: found.flatMap((f) => findOpportunities(project, source, file, f, rules)),
    })
  }
  return { schemaVersion: SCHEMA_VERSION, files, skipped }
}
