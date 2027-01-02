/** All the ways the rules can rewrite one function, and the text each combination gives. */
import ts from "typescript"
import { findFunctions, type FoundFunction, signatureText } from "../analysis/functions.ts"
import type { Project } from "../analysis/project.ts"
import type { RuleInfo, TransformationStep } from "../contracts/index.ts"
import { AkashaError } from "../errors.ts"
import type { Genome } from "../lab/search.ts"
import type { RuleRegistry } from "../rules/registry.ts"
import type { RuleMatch } from "../rules/rule.ts"
import { isTypeScript } from "../rules/syntax.ts"
import { applyEdits, withLineEndingsOf } from "./edits.ts"

export interface Place {
  readonly rule: RuleInfo
  readonly match: RuleMatch
}

export interface Rendered {
  /** The whole file with the rewrites applied. */
  readonly text: string
  /** The function alone, as shown to people. */
  readonly code: string
  readonly history: readonly TransformationStep[]
}

export class VariantSpace {
  readonly places: readonly Place[]
  readonly signature: string
  readonly original: Rendered
  readonly #file: string
  readonly #name: string
  readonly #project: Project
  readonly #knownErrors: readonly string[]
  readonly #declaration: { readonly start: number; readonly end: number }

  constructor(project: Project, file: string, name: string, rules: RuleRegistry) {
    this.#project = project
    this.#file = file
    this.#name = name
    const source = project.source(file)
    const found = findFunctions(source).find((f) => f.name === name)
    if (found === undefined) {
      const names = findFunctions(source).map((f) => f.name)
      const known = names.length === 0 ? "it has none" : `it has ${names.join(", ")}`
      throw new AkashaError("not_found", `no function ${name} in this file; ${known}`)
    }
    if (found.notTargetable !== undefined) {
      throw new AkashaError("unsupported", `${name} cannot be tested: ${found.notTargetable}`)
    }
    const language = isTypeScript(source) ? "typescript" : "javascript"
    const declared = new Map<string, number>()
    this.places = rules
      .list()
      .filter((rule) => rule.languages.includes(language))
      .flatMap((rule) =>
        rule
          .find({ source, checker: project.checker, fn: found.node, declared })
          .map((match) => ({ rule, match })),
      )
    this.signature = signatureText(project.checker, found.node)
    this.#knownErrors = project.errors(file)
    this.#declaration = {
      start: found.declaration.getStart(source),
      end: found.declaration.getEnd(),
    }
    this.original = { text: source.text, code: found.declaration.getText(source), history: [] }
  }

  get forms(): number[] {
    return this.places.map(({ match }) => match.forms.length)
  }

  /** Undefined when two of the chosen rewrites touch the same code. */
  render(genome: Genome): Rendered | undefined {
    const chosen = genome.flatMap((form, i) => {
      const place = this.places[i]
      const picked = form === 0 ? undefined : place?.match.forms[form - 1]
      return place === undefined || picked === undefined ? [] : [{ ...place, form: picked }]
    })
    const text = applyEdits(
      this.original.text,
      chosen.flatMap(({ form }) => form.edits),
    )
    const code = text === undefined ? undefined : this.#codeIn(text)
    if (text === undefined || code === undefined) return undefined
    return {
      text,
      code,
      history: chosen.map(({ rule, match, form }) => ({
        ruleId: rule.id,
        form: form.id,
        line: match.range.line,
        summary: match.summary,
      })),
    }
  }

  /** Puts a function written elsewhere, by a person or a model, in the place of the original. */
  renderHypothesis(code: string, label: string): Rendered {
    const { text } = this.original
    const replaced =
      text.slice(0, this.#declaration.start) +
      withLineEndingsOf(text, code.trim()) +
      text.slice(this.#declaration.end)
    const own = this.#codeIn(replaced)
    if (own === undefined) {
      throw new AkashaError("invalid_input", `${label} does not declare a function ${this.#name}`)
    }
    return {
      text: replaced,
      code: code.trim(),
      history: [{ ruleId: "hypothesis", form: label, line: 1, summary: `written in ${label}` }],
    }
  }

  /** What is wrong with a rendering that is not wrong with the original, types included. */
  typeErrors({ text }: Rendered): string[] {
    return this.#project.withText(this.#file, text, () => {
      const errors = this.#project
        .errors(this.#file)
        .filter((error) => !this.#knownErrors.includes(error))
      if (errors.length > 0) return errors
      const found = this.#find(this.#project.source(this.#file))
      const signature = found === undefined ? "" : signatureText(this.#project.checker, found.node)
      return signature === this.signature
        ? []
        : [`the function's type changes from ${this.signature} to ${signature}`]
    })
  }

  #find(source: ts.SourceFile): FoundFunction | undefined {
    return findFunctions(source).find((f) => f.name === this.#name)
  }

  #codeIn(text: string): string | undefined {
    const source = ts.createSourceFile(this.#file, text, ts.ScriptTarget.Latest, true)
    return this.#find(source)?.declaration.getText(source)
  }
}
