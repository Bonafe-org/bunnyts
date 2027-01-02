/** Makes a failing input smaller while it still fails, so that a person can read it. */

/** Simpler values to try in place of `value`, the simplest first. */
function* simpler(value: unknown): Generator<unknown> {
  if (typeof value === "number") {
    for (const candidate of [0, 1, Math.trunc(value), Math.trunc(value / 2)]) {
      if (!Object.is(candidate, value) && Math.abs(candidate) <= Math.abs(value)) yield candidate
    }
  } else if (typeof value === "string") {
    if (value.length === 0) return
    yield ""
    if (value.length > 1) {
      yield value.slice(0, value.length >> 1)
      yield value.slice(value.length >> 1)
      yield value.slice(1)
      yield value.slice(0, -1)
    }
  } else if (Array.isArray(value)) {
    if (value.length > 1) {
      yield value.slice(0, value.length >> 1)
      yield value.slice(value.length >> 1)
    }
    for (let i = 0; i < value.length; i++) yield value.toSpliced(i, 1)
    for (let i = 0; i < value.length; i++) {
      for (const inner of simpler(value[i])) yield value.with(i, inner)
    }
  } else if (typeof value === "object" && value !== null) {
    if (Object.getPrototypeOf(value) !== Object.prototype) return
    // Fields stay: without one the input would no longer match its type.
    for (const [key, field] of Object.entries(value)) {
      for (const inner of simpler(field)) yield { ...value, [key]: inner }
    }
  }
}

/** `stillFails` is asked at most `budget` times. */
export async function shrink(
  args: readonly unknown[],
  stillFails: (args: readonly unknown[]) => Promise<boolean>,
  budget = 300,
): Promise<readonly unknown[]> {
  let best = args
  let left = budget
  for (let improved = true; improved && left > 0;) {
    improved = false
    search: for (let i = 0; i < best.length; i++) {
      for (const inner of simpler(best[i])) {
        if (left-- <= 0) break search
        const candidate = best.with(i, inner)
        if (await stillFails(candidate)) {
          best = candidate
          improved = true
          break search
        }
      }
    }
  }
  return best
}
