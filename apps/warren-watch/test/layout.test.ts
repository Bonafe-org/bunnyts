import { describe, expect, test } from "bun:test"
import { layout, MIN_COLUMNS, MIN_ROWS, usedRows } from "../src/layout.ts"

describe("layout", () => {
  test("never asks for more rows than the terminal has, at any size", () => {
    for (let columns = MIN_COLUMNS; columns <= 220; columns += 3) {
      for (let rows = MIN_ROWS; rows <= 70; rows++) {
        for (const counts of [
          { workers: 0, tasks: 0 },
          { workers: 1, tasks: 3 },
          { workers: 40, tasks: 500 },
        ]) {
          const l = layout(columns, rows, counts)
          expect(l.tooSmall).toBe(false)
          expect(usedRows(l)).toBeLessThanOrEqual(rows)
          expect(l.taskRows).toBeGreaterThanOrEqual(1)
          expect(l.feedRows).toBeGreaterThanOrEqual(1)
          if (l.sideBySide) expect(l.workersWidth).toBeLessThan(columns - 40)
        }
      }
    }
  })

  test("a busy project fills the window", () => {
    for (const [columns, rows] of [
      [40, 10],
      [80, 24],
      [100, 30],
      [160, 50],
    ] as const) {
      expect(usedRows(layout(columns, rows, { workers: 40, tasks: 500 }))).toBe(rows)
    }
  })

  test("gives up what matters least first as the window shrinks", () => {
    const wide = layout(160, 50, { workers: 3, tasks: 8 })
    expect(wide).toMatchObject({ sideBySide: true, bordered: true, totals: true })
    expect(wide.task).toMatchObject({ id: true, meta: true, time: true })

    const normal = layout(100, 30, { workers: 3, tasks: 8 })
    expect(normal).toMatchObject({ sideBySide: false, bordered: true, workersCollapsed: false })
    expect(normal.event).toEqual({ seq: true, actor: true, type: true })

    const narrow = layout(50, 30, { workers: 3, tasks: 8 })
    expect(narrow.bordered).toBe(false)
    expect(narrow.task).toMatchObject({ id: false, meta: false, time: false })
    expect(narrow.event).toEqual({ seq: false, actor: false, type: false })
    // The bar survives every width.
    expect(narrow.task.bar).toBeGreaterThanOrEqual(6)

    const short = layout(100, 16, { workers: 3, tasks: 8 })
    expect(short).toMatchObject({ bordered: false, workersCollapsed: true, workerRows: 0 })
    expect(layout(100, 10, { workers: 3, tasks: 8 }).totals).toBe(false)
  })

  test("below the minimum only a message is drawn", () => {
    expect(layout(MIN_COLUMNS - 1, 30, { workers: 1, tasks: 1 }).tooSmall).toBe(true)
    expect(layout(100, MIN_ROWS - 1, { workers: 1, tasks: 1 }).tooSmall).toBe(true)
  })
})
