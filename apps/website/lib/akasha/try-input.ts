/** Runs the original and a candidate on one input in the browser and compares what they return. */

/** `script` comes from this repository's recording, never from the reader. */
function load(script: string): (...input: unknown[]) => unknown {
  return new Function(script)()
}

function show(value: unknown): string {
  if (Object.is(value, -0)) return "-0"
  if (typeof value === "number" || value === undefined) return String(value)
  return JSON.stringify(value)
}

function run(script: string, input: string): string {
  try {
    // Parsed for each run, so that one cannot change the other's arguments.
    return show(load(script)(...JSON.parse(input)))
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : "Error"
  }
}

export type Trial =
  | { readonly valid: false }
  | {
      readonly valid: true
      readonly original: string
      readonly candidate: string
      readonly same: boolean
    }

export function tryInput(original: string, candidate: string, input: string): Trial {
  try {
    if (!Array.isArray(JSON.parse(input))) return { valid: false }
  } catch {
    return { valid: false }
  }
  const expected = run(original, input)
  const actual = run(candidate, input)
  return { valid: true, original: expected, candidate: actual, same: expected === actual }
}
