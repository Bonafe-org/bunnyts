/** Finds the first difference between what two implementations did with the same input. */
import type { ExecutionResult, Observation } from "../runtime/adapter.ts"

const typeName = (value: object): string => Object.prototype.toString.call(value).slice(8, -1)

/** The path to the first place two values differ, or undefined. `NaN` equals itself; `0` is not `-0`. */
export function firstDifference(
  a: unknown,
  b: unknown,
  path = "result",
  seen: Map<object, object> = new Map(),
): string | undefined {
  if (Object.is(a, b)) return undefined
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return path
  if (seen.get(a) === b) return undefined
  seen.set(a, b)
  if (typeName(a) !== typeName(b)) return path

  if (a instanceof Date) return Object.is(a.getTime(), (b as Date).getTime()) ? undefined : path
  if (a instanceof RegExp) return String(a) === String(b) ? undefined : path
  if (a instanceof Map || a instanceof Set) {
    const left = [...a]
    const right = [...(b as Map<unknown, unknown> | Set<unknown>)]
    return firstDifference(left, right, `${path}.entries`, seen)
  }
  if (Array.isArray(a) && a.length !== (b as unknown[]).length) return `${path}.length`
  // The order of keys is something a caller can see, and holes show up as missing keys.
  const keys = Object.keys(a)
  const others = Object.keys(b)
  if (keys.length !== others.length) return `${path} (its keys)`
  for (const [i, key] of keys.entries()) {
    if (key !== others[i]) return `${path} (its keys)`
    const inner = Array.isArray(a) ? `${path}[${key}]` : `${path}.${key}`
    const found = firstDifference(
      (a as Record<string, unknown>)[key],
      (b as Record<string, unknown>)[key],
      inner,
      seen,
    )
    if (found !== undefined) return found
  }
  return undefined
}

/** An engine's own message quotes the source, which is what was rewritten. */
const messageText = (message: string): string => message.replace(/ \(evaluating '[\s\S]*'\)$/, "")

const sameList = (a: readonly string[] = [], b: readonly string[] = []): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i])

export interface ComparisonScope {
  /**
   * False across a language boundary, where a result is always a new value: then only the result
   * and whether it failed are compared.
   */
  readonly sameRuntime: boolean
}

/** Where the two differ, in words, or undefined when nothing a caller can see does. */
export function compareResults(
  expected: ExecutionResult,
  actual: ExecutionResult,
  { sameRuntime }: ComparisonScope,
): string | undefined {
  if (expected.status !== actual.status) return `outcome (${expected.status}, ${actual.status})`
  const a: Observation = expected.observation
  const b: Observation = actual.observation
  if (expected.status === "threw") {
    if (!sameRuntime) return undefined
    if (a.error?.name !== b.error?.name) return "the kind of error"
    if (messageText(a.error?.message ?? "") !== messageText(b.error?.message ?? "")) {
      return "the error's message"
    }
  }
  const value = firstDifference(a.value, b.value)
  if (value !== undefined) return value
  if (a.argsAfter !== undefined && b.argsAfter !== undefined) {
    const changed = firstDifference(a.argsAfter, b.argsAfter, "arguments after the call")
    if (changed !== undefined) return changed
  }
  if (!sameRuntime) return undefined
  if (!sameList(a.classes, b.classes)) return "the class of an object in the result"
  if (!sameList(a.aliases, b.aliases))
    return "which parts of the result are the caller's own objects"
  return undefined
}
