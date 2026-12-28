/** Text for bars, meters, spinners and scroll positions. Pure: nothing here draws. */

export interface BarGlyphs {
  readonly full: string
  /** Half a cell, so a bar is precise to half its cells. */
  readonly half: string
  readonly empty: string
}

/** Thin line, as in modern package managers. */
export const LINE_BAR: BarGlyphs = { full: "━", half: "╸", empty: "─" }
/** Blocks every console font has. */
export const BLOCK_BAR: BarGlyphs = { full: "█", half: "▌", empty: "░" }

export interface Bar {
  readonly filled: string
  readonly rest: string
}

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0)

/** A bar `width` cells wide. `filled` and `rest` always add up to `width` cells. */
export function bar(fraction: number, width: number, glyphs: BarGlyphs = LINE_BAR): Bar {
  const cells = Math.max(0, Math.floor(width))
  const halves = Math.round(clamp01(fraction) * cells * 2)
  const full = Math.floor(halves / 2)
  const half = halves % 2 === 1
  return {
    filled: glyphs.full.repeat(full) + (half ? glyphs.half : ""),
    rest: glyphs.empty.repeat(cells - full - (half ? 1 : 0)),
  }
}

/**
 * A bar for work of unknown length: a short block going back and forth.
 * Returns the cells before the block, the block, and the cells after it.
 */
export function bounce(
  frame: number,
  width: number,
  glyphs: BarGlyphs = LINE_BAR,
): { before: string; block: string; after: string } {
  const cells = Math.max(0, Math.floor(width))
  const size = Math.min(cells, Math.max(1, Math.round(cells / 4)))
  const travel = cells - size
  const step = travel === 0 ? 0 : Math.abs(frame) % (travel * 2)
  const at = step <= travel ? step : travel * 2 - step
  return {
    before: glyphs.empty.repeat(at),
    block: glyphs.full.repeat(size),
    after: glyphs.empty.repeat(cells - at - size),
  }
}

/** One cell per slot while they fit; otherwise the same proportion in `max` cells. */
export function meter(used: number, total: number, max = 8): { on: string; off: string } {
  const slots = Math.max(0, Math.floor(total))
  const busy = Math.min(slots, Math.max(0, Math.floor(used)))
  if (slots <= max) return { on: "■".repeat(busy), off: "□".repeat(slots - busy) }
  const on = busy === 0 ? 0 : Math.max(1, Math.round((busy / slots) * max))
  return { on: "■".repeat(on), off: "□".repeat(max - on) }
}

export const SPINNER_DOTS = {
  interval: 80,
  frames: ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"],
} as const
export const SPINNER_LINE = { interval: 130, frames: ["-", "\\", "|", "/"] } as const

/**
 * Where the thumb of a scroll bar sits: rows `[from, to)` of a track `rows` tall, for a
 * window showing `rows` of `total` lines from `start`. Null when everything fits.
 */
export function thumb(
  total: number,
  rows: number,
  start: number,
): { from: number; to: number } | null {
  if (rows <= 0 || total <= rows) return null
  const size = Math.max(1, Math.round((rows * rows) / total))
  const last = total - rows
  const from = Math.round((Math.min(Math.max(0, start), last) / last) * (rows - size))
  return { from, to: from + size }
}

/** `1m05s`, `2h03m`: how long something has been going. */
export function elapsed(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return ""
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m${String(s % 60).padStart(2, "0")}s`
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}m`
}

/** Cells a string takes on screen: emoji and CJK take two. */
export const cells = (text: string): number => Bun.stringWidth(text)

/** Cuts `text` to at most `width` cells, with an ellipsis when something was cut. */
export function clip(text: string, width: number): string {
  if (width <= 0) return ""
  if (cells(text) <= width) return text
  let out = ""
  let used = 0
  for (const ch of text) {
    const w = cells(ch)
    if (used + w > width - 1) break
    out += ch
    used += w
  }
  return `${out}…`
}

/** `clip`, then spaces up to exactly `width` cells. */
export function column(text: string, width: number): string {
  const cut = clip(text, width)
  return cut + " ".repeat(Math.max(0, width - cells(cut)))
}

/**
 * As many of `items` as fit in `width` cells when joined by `separator`, in order; the
 * first is always kept. `dropped` tells whether something was left out.
 */
export function fitItems(
  items: readonly string[],
  width: number,
  separator: string,
): { kept: string[]; dropped: boolean } {
  const kept: string[] = []
  let used = 0
  for (const item of items) {
    const cost = cells(item) + (kept.length === 0 ? 0 : cells(separator))
    if (kept.length > 0 && used + cost > width) return { kept, dropped: true }
    kept.push(item)
    used += cost
  }
  return { kept, dropped: false }
}
