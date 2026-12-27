const values = new WeakMap<object, unknown>()
const MASK = "<redacted>"

/**
 * A secret that cannot be printed by accident. The value lives in a module-private
 * WeakMap, so string conversion, JSON, `console.log`, `Bun.inspect` and spreading all show
 * the mask. Only `reveal` returns it; call that at the one place the secret is used.
 */
export class Redacted<T> {
  /** Type only: keeps `Redacted<string>` and `Redacted<number>` apart. Never set. */
  declare readonly _type?: T

  private constructor() {}

  static make<T>(value: T): Redacted<T> {
    const r = new Redacted<T>()
    values.set(r, value)
    return Object.freeze(r)
  }

  toString(): string {
    return MASK
  }

  toJSON(): string {
    return MASK
  }

  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return MASK
  }
}

export function reveal<T>(secret: Redacted<T> | T): T {
  return secret instanceof Redacted ? (values.get(secret) as T) : secret
}
