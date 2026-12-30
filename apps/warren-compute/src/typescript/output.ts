/** Keeps a listed result inside `maxResults` and `maxOutputBytes` while it is built. */
import { ComputeFailure, type ComputeLimits } from "bunny-warren/compute"

/** Room for the fields around the list: names, brackets, counters, a commit id. */
const ENVELOPE_BYTES = 512

const jsonBytes = (value: unknown): number => Buffer.byteLength(JSON.stringify(value))

export class OutputBudget<T> {
  readonly items: T[] = []
  readonly #maxResults: number
  readonly #maxBytes: number
  #bytes = ENVELOPE_BYTES

  constructor(limits: ComputeLimits) {
    this.#maxResults = limits.maxResults
    this.#maxBytes = limits.maxOutputBytes
  }

  /**
   * Adds `item` when it fits and says whether it did. `trailer` is a value the output
   * will repeat outside the list because of this item, such as a cursor.
   */
  add(item: T, trailer?: unknown): boolean {
    if (this.items.length >= this.#maxResults) return false
    const cost = jsonBytes(item) + 1
    const extra = trailer === undefined ? 0 : jsonBytes(trailer)
    if (this.#bytes + cost + extra > this.#maxBytes) {
      if (this.items.length === 0) {
        throw new ComputeFailure("resource_exhausted", "maxOutputBytes is too small for one item")
      }
      return false
    }
    this.#bytes += cost
    this.items.push(item)
    return true
  }
}
