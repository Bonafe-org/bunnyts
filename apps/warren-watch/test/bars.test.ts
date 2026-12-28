import { describe, expect, test } from "bun:test"
import {
  BLOCK_BAR,
  bar,
  bounce,
  cells,
  clip,
  column,
  elapsed,
  fitItems,
  meter,
  thumb,
} from "../src/bars.ts"

describe("bars", () => {
  test("a bar is always exactly as wide as asked, at any fraction", () => {
    for (const width of [0, 1, 6, 10, 14, 40]) {
      for (let i = -5; i <= 105; i++) {
        const b = bar(i / 100, width)
        expect(cells(b.filled + b.rest)).toBe(width)
      }
    }
    expect(cells(bar(Number.NaN, 8).rest)).toBe(8)
  })

  test("is precise to half a cell and reaches both ends", () => {
    expect(bar(0, 10)).toEqual({ filled: "", rest: "──────────" })
    expect(bar(0.45, 10)).toEqual({ filled: "━━━━╸", rest: "─────" })
    expect(bar(0.5, 10)).toEqual({ filled: "━━━━━", rest: "─────" })
    expect(bar(1, 10)).toEqual({ filled: "━━━━━━━━━━", rest: "" })
    expect(bar(0.25, 6, BLOCK_BAR)).toEqual({ filled: "█▌", rest: "░░░░" })
  })

  test("the moving block stays inside the bar and visits both ends", () => {
    const starts = new Set<number>()
    for (let frame = 0; frame < 60; frame++) {
      const b = bounce(frame, 10)
      expect(cells(b.before + b.block + b.after)).toBe(10)
      starts.add(b.before.length)
    }
    expect(Math.min(...starts)).toBe(0)
    expect(Math.max(...starts)).toBe(10 - bounce(0, 10).block.length)
    expect(cells(bounce(3, 1).block)).toBe(1)
    expect(bounce(3, 0)).toEqual({ before: "", block: "", after: "" })
  })

  test("a slot meter shows each slot, or the proportion when there are many", () => {
    expect(meter(1, 4)).toEqual({ on: "■", off: "□□□" })
    expect(meter(9, 4)).toEqual({ on: "■■■■", off: "" })
    expect(meter(0, 0)).toEqual({ on: "", off: "" })
    const many = meter(1, 64)
    // One busy slot out of many is still visible.
    expect(many.on).toBe("■")
    expect(cells(many.on + many.off)).toBe(8)
    expect(meter(64, 64).off).toBe("")
  })

  test("the scroll thumb covers the track from the first line to the last", () => {
    expect(thumb(10, 10, 0)).toBeNull()
    expect(thumb(100, 10, 0)).toEqual({ from: 0, to: 1 })
    expect(thumb(100, 10, 90)).toEqual({ from: 9, to: 10 })
    // Past the end is the end.
    expect(thumb(100, 10, 500)).toEqual({ from: 9, to: 10 })
    expect(thumb(20, 10, 5)).toEqual({ from: 3, to: 8 })
  })

  test("elapsed time", () => {
    expect(elapsed(0)).toBe("0s")
    expect(elapsed(59_999)).toBe("59s")
    expect(elapsed(65_000)).toBe("1m05s")
    expect(elapsed(3_723_000)).toBe("1h02m")
    expect(elapsed(-1)).toBe("")
  })
})

describe("text that fits", () => {
  test("cuts by screen cells, so emoji and wide characters do not overflow", () => {
    expect(clip("build", 10)).toBe("build")
    expect(clip("index-documents", 10)).toBe("index-doc…")
    for (const text of ["🚀🚀🚀🚀🚀🚀", "日本語のテキスト", "plain text here", "a🐇b🐇c🐇d"]) {
      for (let width = 0; width <= 14; width++) {
        expect(cells(clip(text, width))).toBeLessThanOrEqual(width)
        expect(cells(column(text, width))).toBe(width)
      }
    }
  })

  test("keeps the first items that fit and says when it left some out", () => {
    const items = ["q quit", "tab panel", "enter details"]
    expect(fitItems(items, 80, "  ")).toEqual({ kept: items, dropped: false })
    expect(fitItems(items, 18, "  ")).toEqual({ kept: ["q quit", "tab panel"], dropped: true })
    // The first is kept even when it alone is too wide: the caller truncates it.
    expect(fitItems(items, 2, "  ")).toEqual({ kept: ["q quit"], dropped: true })
    expect(fitItems([], 10, "  ")).toEqual({ kept: [], dropped: false })
  })
})
