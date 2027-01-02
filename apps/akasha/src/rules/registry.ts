/** The set of rules an analysis or experiment uses. */
import type { RuleInfo } from "../contracts/index.ts"
import { AkashaError } from "../errors.ts"
import { constantFold } from "./constant-fold.ts"
import { filterFirst } from "./filter-first.ts"
import { filterLength } from "./filter-length.ts"
import { fuseMapFilter } from "./fuse-map-filter.ts"
import { includesInLoop } from "./includes-in-loop.ts"
import type { Rule } from "./rule.ts"
import { splitJoin } from "./split-join.ts"
import { spreadInReduce } from "./spread-in-reduce.ts"

export const BUILT_IN_RULES: readonly Rule[] = [
  constantFold,
  filterFirst,
  filterLength,
  fuseMapFilter,
  includesInLoop,
  splitJoin,
  spreadInReduce,
]

export class RuleRegistry {
  readonly #rules = new Map<string, Rule>()

  constructor(rules: readonly Rule[] = BUILT_IN_RULES) {
    for (const rule of rules) this.register(rule)
  }

  /** Registering the same rule again does nothing. Another rule under a known id is refused. */
  register(rule: Rule): void {
    const known = this.#rules.get(rule.id)
    if (known === rule) return
    if (known !== undefined) {
      throw new AkashaError("conflict", `another rule is already registered as ${rule.id}`)
    }
    this.#rules.set(rule.id, rule)
  }

  /** In order of id, so the order they were registered in cannot change a result. */
  list(): readonly Rule[] {
    return [...this.#rules.values()].sort((a, b) => (a.id < b.id ? -1 : 1))
  }

  describe(): RuleInfo[] {
    return this.list().map(({ find: _find, ...info }) => info)
  }
}
