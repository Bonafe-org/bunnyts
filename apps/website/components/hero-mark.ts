// The BunnyTS wordmark and mark, drawn on a grid instead of outlined from a font.
// The letterforms are the same block capitals the CLI prints (`packages/cli/src/banner.ts`),
// so the terminal, the hero and the downloadable SVGs are one design. Building the
// path from the grid keeps first paint and the particle mask independent of fonts.

const LETTERS: Readonly<Record<string, readonly string[]>> = {
  B: ["######.", "##...##", "######.", "##...##", "######."],
  U: ["##...##", "##...##", "##...##", "##...##", ".#####."],
  N: ["###..##", "####.##", "##.####", "##..###", "##...##"],
  Y: ["##...##", ".##.##.", "..###..", "..###..", "..###.."],
  T: ["#######", "..###..", "..###..", "..###..", "..###.."],
  S: [".######", "##.....", ".#####.", ".....##", "######."],
}

const CELL_WIDTH = 10
const CELL_HEIGHT = 18
const ROWS = 5
const LETTER_COLUMNS = 7
const LETTER_GAP = 1
const WORD_GAP = 3

const NAME = "BUNNY"
const SUFFIX = "TS"

function wordColumns(text: string): number {
  return text.length * LETTER_COLUMNS + (text.length - 1) * LETTER_GAP
}

/** One closed rectangle per horizontal run of filled cells. */
function wordPath(text: string, startColumn: number): string {
  const parts: string[] = []
  for (let row = 0; row < ROWS; row++) {
    const line = [...text].map((ch) => LETTERS[ch]![row]!).join(".".repeat(LETTER_GAP))
    for (let col = 0; col < line.length; col++) {
      if (line[col] !== "#") continue
      let end = col
      while (line[end + 1] === "#") end++
      const x = (startColumn + col) * CELL_WIDTH
      const width = (end - col + 1) * CELL_WIDTH
      parts.push(`M${x} ${row * CELL_HEIGHT}h${width}v${CELL_HEIGHT}h${-width}Z`)
      col = end
    }
  }
  return parts.join("")
}

const SUFFIX_COLUMN = wordColumns(NAME) + WORD_GAP

export const MARK_WIDTH = (SUFFIX_COLUMN + wordColumns(SUFFIX)) * CELL_WIDTH
export const MARK_HEIGHT = ROWS * CELL_HEIGHT

/** `BUNNY`, set in white. */
export const NAME_PATH = wordPath(NAME, 0)
/** `TS`, set in blood red. */
export const SUFFIX_PATH = wordPath(SUFFIX, SUFFIX_COLUMN)
/** The whole wordmark as one silhouette, for masks and single-color uses. */
export const MARK_PATH = NAME_PATH + SUFFIX_PATH

/**
 * The mark: a rabbit head in profile on a 100×100 grid. Two ears of unequal
 * height, a head that runs forward past them, and a square eye cut out by
 * winding the inner rectangle the other way.
 */
export const ICON_SIZE = 100
export const ICON_PATH = "M20 4H38V44H50V16H68V44H88V96H12V44H20ZM62 58V70H74V58Z"
/** The eye cut out of `ICON_PATH`, filled red wherever the mark is drawn in color. */
export const ICON_EYE_PATH = "M62 58H74V70H62Z"

export const BRAND = {
  ink: "#0b0b0c",
  white: "#ffffff",
  blood: "#ff1a2b",
  /** The accent on light surfaces, where the vivid red is too bright for text. */
  bloodInk: "#b80f1c",
} as const

export const SURGE_PERIOD = 3.6

let mask: Uint8ClampedArray | undefined

export function getMarkMask() {
  if (!mask) {
    const canvas = document.createElement("canvas")
    canvas.width = MARK_WIDTH
    canvas.height = MARK_HEIGHT
    const ctx = canvas.getContext("2d")
    if (!ctx) return null
    ctx.fill(new Path2D(MARK_PATH))
    mask = ctx.getImageData(0, 0, MARK_WIDTH, MARK_HEIGHT).data
  }
  const pixels = mask
  return (x: number, y: number) =>
    x >= 0 &&
    x < MARK_WIDTH &&
    y >= 0 &&
    y < MARK_HEIGHT &&
    (pixels[(y * MARK_WIDTH + x) * 4 + 3] ?? 0) > 127
}
