/** `loadAhead`: several loads at once, results in order, nothing left running. */
import { describe, expect, test } from "bun:test"
import { loadAhead } from "../src/typescript/ahead.ts"

const numbers = (count: number): number[] => Array.from({ length: count }, (_, i) => i)

/** A load that takes longer for earlier items, so finishing order is not asking order. */
function tracked(count: number) {
  const state = { running: 0, most: 0, started: [] as number[], finished: 0 }
  const load = async (item: number): Promise<number> => {
    state.started.push(item)
    state.running++
    state.most = Math.max(state.most, state.running)
    await Bun.sleep((count - item) % 7)
    state.running--
    state.finished++
    return item * 10
  }
  return { state, load }
}

describe("loadAhead", () => {
  test("yields every result in the order asked, whatever finishes first", async () => {
    const { state, load } = tracked(40)
    const seen: number[] = []
    for await (const value of loadAhead(numbers(40), 8, load)) seen.push(value)
    expect(seen).toEqual(numbers(40).map((n) => n * 10))
    expect(state.started).toEqual(numbers(40))
  })

  test("runs up to the limit at once, and never more", async () => {
    const { state, load } = tracked(40)
    for await (const _ of loadAhead(numbers(40), 8, load)) {
      // Only the count matters.
    }
    expect(state.most).toBe(8)

    const single = tracked(10)
    for await (const _ of loadAhead(numbers(10), 1, single.load)) {
      // One at a time is the old behaviour.
    }
    expect(single.state.most).toBe(1)
  })

  test("a failure is thrown at its turn, after the results before it", async () => {
    const seen: number[] = []
    const load = async (item: number): Promise<number> => {
      // The failing load finishes first; the ones before it are still running.
      if (item === 5) throw new Error("five failed")
      await Bun.sleep(5)
      return item
    }
    const consume = async (): Promise<void> => {
      for await (const value of loadAhead(numbers(20), 8, load)) seen.push(value)
    }
    await expect(consume()).rejects.toThrow("five failed")
    expect(seen).toEqual([0, 1, 2, 3, 4])
  })

  test("of two failures, the earlier item's is the one thrown", async () => {
    const load = async (item: number): Promise<number> => {
      if (item === 6) throw new Error("six failed")
      if (item === 3) {
        await Bun.sleep(10)
        throw new Error("three failed")
      }
      return item
    }
    const consume = async (): Promise<void> => {
      for await (const _ of loadAhead(numbers(10), 8, load)) {
        // Runs until the first failure in order.
      }
    }
    await expect(consume()).rejects.toThrow("three failed")
  })

  test("a consumer that stops starts nothing more and leaves nothing running", async () => {
    const { state, load } = tracked(100)
    for await (const value of loadAhead(numbers(100), 8, load)) {
      if (value === 30) break
    }
    // Item 3 was being consumed; at most the next 8 had been started behind it.
    expect(state.started.length).toBeLessThanOrEqual(3 + 1 + 8)
    expect(state.running).toBe(0)
    expect(state.finished).toBe(state.started.length)
    const startedAtBreak = state.started.length
    await Bun.sleep(20)
    expect(state.started.length).toBe(startedAtBreak)
  })

  test("a failure the consumer never reaches is not reported anywhere", async () => {
    const load = async (item: number): Promise<number> => {
      if (item === 4) throw new Error("never reached")
      return item
    }
    const seen: number[] = []
    for await (const value of loadAhead(numbers(10), 8, load)) {
      seen.push(value)
      if (value === 1) break
    }
    expect(seen).toEqual([0, 1])
  })

  test("no items, no loads", async () => {
    let calls = 0
    for await (const _ of loadAhead([], 8, async () => calls++)) {
      // Never entered.
    }
    expect(calls).toBe(0)
  })
})
