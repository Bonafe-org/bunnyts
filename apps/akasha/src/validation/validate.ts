/** Runs a candidate and the original on the same inputs and looks for any difference. */
import type { Counterexample, Validation } from "../contracts/index.ts"
import type { ExecutionResult, RuntimeSession } from "../runtime/adapter.ts"
import { compareResults } from "./compare.ts"
import { shrink } from "./shrink.ts"

const MAX_PRINTED = 400

export function print(value: unknown): string {
  const text = Bun.inspect(value, { depth: 6, compact: true }).replaceAll(/\s*\n\s*/g, " ")
  return text.length > MAX_PRINTED ? `${text.slice(0, MAX_PRINTED)}…` : text
}

function printResult(result: ExecutionResult): string {
  const { status, observation } = result
  if (status === "returned") return print(observation.value)
  if (status === "threw") return `${observation.error?.name}: ${observation.error?.message}`
  return status
}

export interface ValidateOptions {
  readonly candidateId: string
  readonly original: RuntimeSession
  readonly candidate: RuntimeSession
  readonly inputs: readonly (readonly unknown[])[]
  readonly seed: number
  readonly constraints: readonly string[]
  readonly typeErrors: readonly string[]
  readonly sameRuntime: boolean
  readonly timeoutMs: number
}

export async function validate(options: ValidateOptions): Promise<Validation> {
  const { original, candidate, timeoutMs, sameRuntime } = options
  const base = {
    candidateId: options.candidateId,
    seed: options.seed,
    constraints: options.constraints,
    typeErrors: options.typeErrors,
  }
  if (options.typeErrors.length > 0) {
    return { ...base, verdict: "refuted", cases: 0, reason: "it does not fit the types around it" }
  }
  const run = async (args: readonly unknown[]) => {
    const expected = await original.execute({ args, timeoutMs })
    const actual = await candidate.execute({ args, timeoutMs })
    return { expected, actual, where: compareResults(expected, actual, { sameRuntime }) }
  }

  let compared = 0
  let unusable = 0
  for (const args of options.inputs) {
    const { expected, actual, where } = await run(args)
    if (!["returned", "threw"].includes(expected.status)) {
      // The original itself gives nothing to compare with here.
      unusable++
      continue
    }
    if (actual.status === "unreadable") {
      return {
        ...base,
        verdict: "inconclusive",
        cases: compared,
        reason: "its result cannot be read",
      }
    }
    compared++
    if (where === undefined) continue
    const smallest = await shrink(args, async (smaller) => (await run(smaller)).where !== undefined)
    const last = await run(smallest)
    // A difference that does not repeat is not evidence of one.
    if (last.where === undefined) {
      return {
        ...base,
        verdict: "inconclusive",
        cases: compared,
        reason: "the same input gave different results when it was repeated",
      }
    }
    const counterexample: Counterexample = {
      input: smallest.map(print).join(", "),
      expected: printResult(last.expected),
      actual: printResult(last.actual),
      where: last.where,
    }
    return { ...base, verdict: "refuted", cases: compared, counterexample }
  }
  if (compared === 0 || unusable > options.inputs.length / 10) {
    const reason = `the original gave no result to compare for ${unusable} of ${options.inputs.length} inputs`
    return { ...base, verdict: "inconclusive", cases: compared, reason }
  }
  return { ...base, verdict: "no-counterexample", cases: compared }
}

/** True when the original gives the same answer twice. Otherwise no comparison means anything. */
export async function isRepeatable(
  original: RuntimeSession,
  inputs: readonly (readonly unknown[])[],
  timeoutMs: number,
): Promise<boolean> {
  for (const args of inputs.slice(0, 20)) {
    const first = await original.execute({ args, timeoutMs })
    const second = await original.execute({ args, timeoutMs })
    if (compareResults(first, second, { sameRuntime: true }) !== undefined) return false
  }
  return true
}
