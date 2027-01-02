/** Makes input values from shapes: awkward ones to test with, ordinary ones to measure with. */
import { seededRandom } from "../bench/statistics.ts"
import type { Shape } from "./shape.ts"

export type Purpose = "test" | "measure"

const AWKWARD_NUMBERS = [
  0,
  -0,
  1,
  -1,
  2,
  0.5,
  -0.5,
  10,
  18,
  255,
  1e21,
  2 ** 31,
  2 ** 53,
  1e-7,
  NaN,
  Infinity,
  -Infinity,
]
const AWKWARD_INTEGERS = [0, 1, -1, 2, 255, 2 ** 31 - 1, -(2 ** 31)]
/** Names every object already has, text that means something to replace, and multi-unit characters. */
const AWKWARD_STRINGS = [
  "",
  " ",
  "a",
  "b",
  "__proto__",
  "constructor",
  "toString",
  "$&",
  "$1",
  "0",
  "1",
  "a b  c",
  "é",
  "👍🏽",
  "\n",
  "\u0000",
]
const LETTERS = "abcdefghijklmnopqrstuvwxyz"

class Maker {
  readonly #random: () => number
  readonly #purpose: Purpose
  readonly #size: number

  constructor(random: () => number, purpose: Purpose, size: number) {
    this.#random = random
    this.#purpose = purpose
    this.#size = size
  }

  #below(n: number): number {
    return Math.floor(this.#random() * n)
  }

  #pick<T>(items: readonly T[]): T {
    return items[this.#below(items.length)] as T
  }

  #number(): number {
    if (this.#purpose === "measure") return Math.round(this.#random() * 1e5) / 100
    const roll = this.#random()
    if (roll < 0.35) return this.#pick(AWKWARD_NUMBERS)
    if (roll < 0.75) return this.#below(40) - 10
    return (this.#random() - 0.5) * 2000
  }

  #integer(): number {
    if (this.#purpose === "test" && this.#random() < 0.35) return this.#pick(AWKWARD_INTEGERS)
    return this.#below(2000) - 1000
  }

  #string(): string {
    if (this.#purpose === "test" && this.#random() < 0.5) return this.#pick(AWKWARD_STRINGS)
    // Few letters when testing, so that equal strings come up.
    const letters = this.#purpose === "test" ? 3 : LETTERS.length
    const words = this.#purpose === "test" ? 1 + this.#below(3) : 2
    return Array.from({ length: words }, () =>
      Array.from({ length: 1 + this.#below(6) }, () => LETTERS[this.#below(letters)]).join(""),
    ).join(" ")
  }

  make(shape: Shape, depth = 0): unknown {
    switch (shape.kind) {
      case "number":
        return this.#number()
      case "integer":
        return this.#integer()
      case "string":
        return this.#string()
      case "boolean":
        return this.#random() < 0.5
      case "literal":
        return shape.value
      case "json":
        return this.#pick([null, true, this.#number(), this.#string(), [], {}])
      case "array": {
        // An input's size is the length of its outer arrays. Nested ones stay short.
        const most = depth === 0 ? this.#size : 4
        const length = this.#purpose === "measure" && depth === 0 ? most : this.#below(most + 1)
        return Array.from({ length }, () => this.make(shape.element, depth + 1))
      }
      case "tuple":
        return shape.elements.map((element) => this.make(element, depth))
      case "record": {
        const entries = Array.from({ length: this.#below(5) }, () => [
          this.#string(),
          this.make(shape.value, depth + 1),
        ])
        return Object.fromEntries(entries)
      }
      case "object": {
        const entries = shape.fields
          .filter((field) => !field.optional || this.#random() < 0.6)
          .map((field) => [field.name, this.make(field.shape, depth + 1)])
        return Object.fromEntries(entries)
      }
      case "union":
        return this.make(this.#pick(shape.options), depth)
    }
  }
}

/** The same seed always gives the same inputs. Test inputs grow from empty to `size`. */
export function generateInputs(
  shapes: readonly Shape[],
  options: {
    readonly seed: number
    readonly count: number
    readonly size: number
    readonly purpose: Purpose
  },
): unknown[][] {
  const random = seededRandom(options.seed)
  return Array.from({ length: options.count }, (_, i) => {
    const grown = options.purpose === "measure" ? options.size : Math.min(i, options.size)
    const maker = new Maker(random, options.purpose, grown)
    return shapes.map((shape) => maker.make(shape))
  })
}
