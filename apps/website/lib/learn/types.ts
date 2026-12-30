/** What a lesson's exercise is made of, and the pure function that marks a run against it. */
import type { PlaygroundProject, PlaygroundRequest, RunOutcome } from "../playground/protocol"

export interface Expectation {
  readonly status: number
  /** Compared as a subset: every key listed must be present and equal; arrays match in full. */
  readonly json?: unknown
  /** A response header that must be present, and equal `value` when one is given. */
  readonly header?: { readonly name: string; readonly value?: string }
  /** Text that must not appear anywhere in the body. */
  readonly bodyExcludes?: string
}

export interface LessonCheck {
  /** What the check asks for, in words the lesson uses. */
  readonly label: string
  readonly request: PlaygroundRequest
  readonly expect: Expectation
}

export interface Exercise {
  /** What the editor opens with. It runs, and fails at least one check. */
  readonly starter: PlaygroundProject
  /** One way to pass every check; shown on request. */
  readonly solution: PlaygroundProject
  /** Sent in order to a freshly built app, so a later check can rely on an earlier one. */
  readonly checks: readonly LessonCheck[]
}

export interface CheckResult {
  readonly label: string
  readonly passed: boolean
  /** Why it failed, in terms of what the app answered. */
  readonly detail?: string
}

function describe(value: unknown): string {
  return JSON.stringify(value) ?? String(value)
}

/** The first difference between what was expected and what came back, or `undefined`. */
function mismatch(expected: unknown, actual: unknown, path: string): string | undefined {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return `${path} should be a list, got ${describe(actual)}`
    if (actual.length !== expected.length) {
      return `${path} should have ${expected.length} item(s), got ${actual.length}`
    }
    for (let index = 0; index < expected.length; index++) {
      const found = mismatch(expected[index], actual[index], `${path}[${index}]`)
      if (found) return found
    }
    return undefined
  }
  if (typeof expected === "object" && expected !== null) {
    if (typeof actual !== "object" || actual === null || Array.isArray(actual)) {
      return `${path} should be an object, got ${describe(actual)}`
    }
    for (const [key, value] of Object.entries(expected)) {
      const found = mismatch(value, (actual as Record<string, unknown>)[key], `${path}.${key}`)
      if (found) return found
    }
    return undefined
  }
  return Object.is(expected, actual)
    ? undefined
    : `${path} should be ${describe(expected)}, got ${describe(actual)}`
}

function evaluate(check: LessonCheck, outcome: RunOutcome | undefined): string | undefined {
  if (!outcome) return "The app did not answer this request."
  if (!outcome.ok) return outcome.error.message
  const { response } = outcome
  const { expect } = check

  if (response.status !== expect.status) {
    return `Expected status ${expect.status}, got ${response.status}.`
  }
  if (expect.header) {
    const name = expect.header.name.toLowerCase()
    const found = response.headers.find(([header]) => header.toLowerCase() === name)
    if (!found) return `The response has no ${name} header.`
    if (expect.header.value !== undefined && found[1] !== expect.header.value) {
      return `The ${name} header should be ${describe(expect.header.value)}, got ${describe(found[1])}.`
    }
  }
  if (expect.json !== undefined) {
    let parsed: unknown
    try {
      parsed = JSON.parse(response.body)
    } catch {
      return "The response body is not JSON."
    }
    const found = mismatch(expect.json, parsed, "body")
    if (found) return `${found}.`
  }
  if (expect.bodyExcludes !== undefined && response.body.includes(expect.bodyExcludes)) {
    return `The response body should not contain ${describe(expect.bodyExcludes)}.`
  }
  return undefined
}

/** Marks each check against the outcome of its request. A project that failed to load fails all. */
export function evaluateChecks(
  checks: readonly LessonCheck[],
  outcomes: readonly RunOutcome[],
): readonly CheckResult[] {
  const loadFailure = outcomes.length === 1 && outcomes[0]?.ok === false ? outcomes[0] : undefined
  return checks.map((check, index) => {
    const detail = evaluate(check, loadFailure ?? outcomes[index])
    return detail === undefined
      ? { label: check.label, passed: true }
      : { label: check.label, passed: false, detail }
  })
}
