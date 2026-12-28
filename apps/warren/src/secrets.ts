/**
 * Recognises credentials by shape, so they can be kept out of logs and out of stored
 * records. Only formats that are unlikely to be anything else are listed; a secret in a
 * format not listed here is not found.
 */
const SHAPES: readonly RegExp[] = [
  /wrn_[A-Za-z0-9_-]{8,}/g, // Warren
  /sk-ant-[A-Za-z0-9_-]{20,}/g, // Anthropic
  /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/g, // OpenAI
  /\bgh[pousr]_[A-Za-z0-9]{36,}/g, // GitHub
  /\bgithub_pat_[A-Za-z0-9_]{40,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, // AWS access key id
  /\bAIza[0-9A-Za-z_-]{35}\b/g, // Google API key
  /\bxox[abeprs]-[A-Za-z0-9-]{10,}/g, // Slack
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
  /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s/:@]+:[^\s/@]+@/g, // URL with a password
]

export const MASK = "<redacted>"

export function containsSecret(text: string): boolean {
  return SHAPES.some((shape) => {
    shape.lastIndex = 0
    return shape.test(text)
  })
}

/** Replaces every recognised credential in the text. */
export function scrub(text: string): string {
  let out = text
  for (const shape of SHAPES) out = out.replace(shape, MASK)
  return out
}

/**
 * Where a credential sits in a JSON value, as a path such as `payload.env.KEY`, or null.
 * Keys are checked as well as values.
 */
export function findSecret(value: unknown, path = ""): string | null {
  if (typeof value === "string") return containsSecret(value) ? path || "(value)" : null
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const found = findSecret(value[i], `${path}[${i}]`)
      if (found !== null) return found
    }
    return null
  }
  if (typeof value === "object" && value !== null) {
    let n = 0
    for (const [k, v] of Object.entries(value)) {
      n++
      // Never repeat a key that is itself a credential.
      if (containsSecret(k)) return `${path === "" ? "" : `${path}.`}(key ${n})`
      const found = findSecret(v, path === "" ? k : `${path}.${k}`)
      if (found !== null) return found
    }
  }
  return null
}

/** A copy of a JSON value with every recognised credential replaced. */
export function scrubDeep<T>(value: T): T {
  if (typeof value === "string") return scrub(value) as T
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v)) as T
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[scrub(k)] = scrubDeep(v)
    return out as T
  }
  return value
}
