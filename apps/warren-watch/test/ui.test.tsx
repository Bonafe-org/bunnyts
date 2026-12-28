/** The screen at many terminal sizes, and while the terminal is resized. No server needed. */
import { describe, expect, test } from "bun:test"
import { cells } from "../src/bars.ts"
import { MIN_COLUMNS, MIN_ROWS } from "../src/layout.ts"
import { type Actions, App, type Store } from "../src/ui.tsx"
import { type Fixture, fixture } from "./fixture.ts"
import { type Terminal, terminal } from "./terminal.tsx"

const store = (f: Fixture): Store => ({ get: () => f.snap, subscribe: () => () => {} })
const PAGE_DOWN = "\u001b[6~"

/** Every row is inside the window: nothing wraps, nothing is pushed off the bottom. */
function expectFits(t: Terminal, columns: number, rows: number, what: string): void {
  const lines = t.lines()
  expect(lines.length, `${what}: rows at ${columns}x${rows}`).toBe(rows)
  for (const line of lines) {
    expect(cells(line), `${what} at ${columns}x${rows}: ${line}`).toBeLessThanOrEqual(columns)
  }
}

function open(
  f: Fixture,
  columns: number,
  rows: number,
  props: Partial<Parameters<typeof App>[0]> = {},
) {
  return terminal(<App store={store(f)} title="Demo (demo)" {...props} />, columns, rows)
}

const SIZES: readonly (readonly [number, number])[] = [
  [40, 10],
  [44, 12],
  [52, 15],
  [60, 24],
  [70, 20],
  [80, 24],
  [100, 30],
  [119, 23],
  [120, 24],
  [140, 34],
  [200, 60],
]

describe("the screen fits the terminal", () => {
  test("main screen and both detail screens, at every size, with emoji and with symbols", async () => {
    for (const emoji of [true, false]) {
      for (const f of [fixture(0), fixture(8, 6), fixture(60, 40)]) {
        for (const [columns, rows] of SIZES) {
          const t = open(f, columns, rows, { emoji })
          try {
            await Bun.sleep(5)
            expectFits(t, columns, rows, "main")
            expect(t.text()).toContain("Bunny Warren")
            expect(t.text()).toContain("q quit")
            if (f.view.tasks.size === 0) continue
            await t.press("\r", 5)
            expectFits(t, columns, rows, "event detail")
            await t.press("\u001b", 40)
            await t.press("\t", 5)
            await t.press("\r", 5)
            expectFits(t, columns, rows, "task detail")
            expect(t.text()).toContain("esc back")
          } finally {
            t.unmount()
          }
        }
      }
    }
  }, 60_000)

  test("what is dropped when narrow is the least important; the bars stay", async () => {
    const f = fixture(8, 6)
    const wide = open(f, 140, 34)
    const narrow = open(f, 44, 14)
    try {
      await Bun.sleep(10)
      // Wide: workers beside tasks, every column.
      const top = wide.lines().find((l) => l.includes("Workers"))!
      expect(top).toContain("Tasks")
      expect(wide.text()).toMatch(/build\s+running\s+━━━━╸─────\s+45% try 1 · \w{6}/)
      expect(wide.text()).toContain("[warren.task.created]")
      expect(wide.text()).toMatch(/■■□□ 2\/4 busy/)

      // Narrow: no ids, no event types, workers in one line; state, bar and percentage remain.
      const text = narrow.text()
      expect(text).toMatch(/build\s+running\s+━━╸───\s+45%/)
      expect(text).toContain("workers 2/3 online, 4/7 busy")
      expect(text).not.toContain("[warren.")
      expect(text).not.toContain("╭")
      expect(text).toContain("needs")
      // Keys that do not fit are left out, and that is said.
      expect(narrow.lines().at(-1)).toMatch(/^q quit {2}tab panel .*…$/)
    } finally {
      wide.unmount()
      narrow.unmount()
    }
  })

  test("below the minimum it says so, and q still quits", async () => {
    const t = open(fixture(8), MIN_COLUMNS - 1, MIN_ROWS)
    await Bun.sleep(10)
    expectFits(t, MIN_COLUMNS - 1, MIN_ROWS, "too small")
    expect(t.text()).toContain(`Terminal too small: ${MIN_COLUMNS - 1}×${MIN_ROWS}`)
    expect(t.text()).not.toContain("Tasks")
    let exited = false
    void t.exited.then(() => {
      exited = true
    })
    await t.press("q")
    await Promise.race([t.exited, Bun.sleep(5000)])
    expect(exited).toBe(true)
  })
})

describe("resizing while it runs", () => {
  test("redraws for the new size and keeps what was selected and open", async () => {
    const f = fixture(8, 6)
    const t = open(f, 140, 40)
    try {
      await t.press("\t")
      await t.press("\u001b[B")
      await t.press("\u001b[B")
      expect(t.text()).toContain("▸🚀")
      const before = t.lines().find((l) => l.includes("▸🚀"))!
      expect(before).toContain("build")

      for (const [columns, rows] of [
        [90, 26],
        [60, 16],
        [41, 11],
        [200, 55],
        [80, 24],
      ] as const) {
        await t.resize(columns, rows)
        expectFits(t, columns, rows, "after resize")
        // The same task is still the selected one.
        expect(t.lines().find((l) => l.includes("▸🚀"))).toContain("build")
      }

      // Too small and back: nothing is lost.
      await t.resize(30, 8)
      expect(t.text()).toContain("Terminal too small: 30×8")
      await t.resize(100, 30)
      expect(t.lines().find((l) => l.includes("▸🚀"))).toContain("build")

      // A detail screen follows the size too, and stays open.
      await t.press("\r")
      expect(t.text()).toContain(`Task ${f.taskIds[1]}`)
      for (const [columns, rows] of [
        [50, 12],
        [160, 45],
      ] as const) {
        await t.resize(columns, rows)
        expectFits(t, columns, rows, "detail after resize")
        expect(t.text()).toContain("Task ")
        expect(t.text()).toContain("esc back")
      }
    } finally {
      t.unmount()
    }
  })

  test("a taller window shows more tasks and events, a shorter one says how many are hidden", async () => {
    const f = fixture(60, 40)
    const t = open(f, 100, 24)
    try {
      await Bun.sleep(10)
      const count = (): number => t.lines().filter((l) => / try \d · /.test(l)).length
      const small = count()
      expect(t.text()).toContain(`${60 - small} more`)
      await t.resize(100, 60)
      const big = count()
      expect(big).toBeGreaterThan(small)
      expect(t.text()).toContain(`${60 - big} more`)
      await t.resize(100, 24)
      expect(count()).toBe(small)
    } finally {
      t.unmount()
    }
  })

  test("after shrinking, an approval still needs the whole input on screen", async () => {
    const f = fixture(8)
    const lines = Array.from({ length: 30 }, (_, i) => `step ${i}`)
    const decided: string[] = []
    const actions: Actions = {
      task: async () => ({ input: { steps: lines }, requiredLabels: [], maxAttempts: 1 }),
      decide: async (_id, verdict) => {
        decided.push(verdict)
      },
    }
    const t = open(f, 100, 60, { actions })
    try {
      // On a tall window the whole input is visible at once.
      await t.press("\t")
      await t.press("\r")
      await t.waitFor('"step 29"')
      await t.waitFor("input read in full")
      expect(t.text()).toContain("proposed")
      await t.press("\u001b")

      // Opened again on a short one, it is not.
      await t.resize(100, 14)
      await t.press("\r")
      await t.waitFor(/input read [━╸─]+ \d+\/39 lines/)
      expect(t.text()).not.toContain('"step 29"')
      expect(await t.press("a")).toContain("scroll down to read the whole input first")
      for (let i = 0; i < 12; i++) await t.press(PAGE_DOWN, 10)
      expect(await t.press("a")).toContain("Approve this task exactly as shown above?")
      await t.press("y")
      await t.waitFor("✔ approved")
      expect(decided).toEqual(["approve"])
    } finally {
      t.unmount()
    }
  })
})

describe("progress and motion", () => {
  test("a running task without a percentage has a bar that moves; with --no-motion it does not", async () => {
    const f = fixture(8)
    const row = (t: Terminal): string => t.lines().find((l) => l.includes("index-doc"))!
    const moving = open(f, 100, 30)
    const still = open(f, 100, 30, { motion: false })
    try {
      await Bun.sleep(20)
      const seen = new Set<string>()
      const stillSeen = new Set<string>()
      for (let i = 0; i < 8; i++) {
        seen.add(row(moving).match(/running\s+(\S+)/)![1]!)
        stillSeen.add(row(still).match(/running\s+(\S+)/)![1]!)
        await Bun.sleep(130)
      }
      expect(seen.size).toBeGreaterThan(2)
      for (const b of seen) expect(cells(b)).toBe(10)
      expect([...stillSeen]).toEqual(["──────────"])
    } finally {
      moving.unmount()
      still.unmount()
    }
  })

  test("a long detail has a scroll bar that follows the position", async () => {
    const t = open(fixture(8, 6), 100, 16)
    try {
      await t.press("\r")
      const thumbRows = (): number[] =>
        t.lines().flatMap((l, i) => (l.trimEnd().endsWith("┃") ? [i] : []))
      const top = thumbRows()
      expect(top.length).toBeGreaterThan(0)
      expect(t.text()).toMatch(/lines 1-\d+ of \d+/)
      for (let i = 0; i < 5; i++) await t.press(PAGE_DOWN, 10)
      const bottom = thumbRows()
      expect(bottom[0]!).toBeGreaterThan(top[0]!)
      // A short one has none.
      await t.resize(100, 60)
      expect(thumbRows()).toEqual([])
    } finally {
      t.unmount()
    }
  })
})

describe("input that arrives late", () => {
  test("scrolling before the input arrived does not count as having read it", async () => {
    const lines = Array.from({ length: 30 }, (_, i) => `step ${i}`)
    let deliver: () => void = () => {}
    const decided: string[] = []
    const actions: Actions = {
      task: () =>
        new Promise((resolve) => {
          deliver = () => resolve({ input: { steps: lines }, requiredLabels: [], maxAttempts: 1 })
        }),
      decide: async (_id, verdict) => {
        decided.push(verdict)
      },
    }
    const t = open(fixture(8), 100, 16, { actions })
    try {
      await t.press("\t")
      await t.press("\r")
      expect(t.text()).toContain("not read yet")
      for (let i = 0; i < 6; i++) await t.press(PAGE_DOWN, 10)
      expect(await t.press("a")).toContain("the input has not been read yet")
      deliver()
      // Back at the first line, and approving still asks for the rest.
      await t.waitFor('"step 0"')
      expect(t.text()).toContain("Input given to the worker")
      expect(await t.press("a")).toContain("scroll down to read the whole input first")
      expect(decided).toEqual([])
    } finally {
      t.unmount()
    }
  })
})
