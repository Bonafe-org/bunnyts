/**
 * BunnyTS terminal wordmark & banner.
 *
 * Upright block capitals, `BUNNY` in white and `TS` in the red accent — the
 * same two flat colors as the site (`--color-fg`, `--color-blood` in
 * `apps/website/app/globals.css`). No gradients: the mark reads the same at
 * every color depth.
 *
 * Adapts to terminal capabilities:
 *   - 24-bit truecolor (`COLORTERM=truecolor|24bit`) — exact brand colors
 *   - 256-color (`TERM=*256color*`)                  — nearest xterm-256 pair
 *   - 16-color                                       — bold white + bold red
 *   - `NO_COLOR` / plain                             — monochrome Unicode
 *   - `TERM=dumb` / non-Unicode                      — ASCII fallback
 *
 * Suppressed when `--json`, `--quiet`, `CI`, `BUNNY_NO_BANNER`, or non-TTY.
 */

const LETTERS: Readonly<Record<string, readonly string[]>> = {
  B: ["██████ ", "██   ██", "██████ ", "██   ██", "██████ "],
  U: ["██   ██", "██   ██", "██   ██", "██   ██", " █████ "],
  N: ["███  ██", "████ ██", "██ ████", "██  ███", "██   ██"],
  Y: ["██   ██", " ██ ██ ", "  ███  ", "  ███  ", "  ███  "],
  T: ["███████", "  ███  ", "  ███  ", "  ███  ", "  ███  "],
  S: [" ██████", "██     ", " █████ ", "     ██", "██████ "],
}

const ROW_COUNT = 5
const LETTER_GAP = " "
const WORD_GAP = "   "

function word(text: string, row: number): string {
  return [...text].map((ch) => LETTERS[ch]![row]!).join(LETTER_GAP)
}

function buildRows(): { readonly name: string; readonly suffix: string }[] {
  return Array.from({ length: ROW_COUNT }, (_, row) => ({
    name: word("BUNNY", row) + WORD_GAP,
    suffix: word("TS", row),
  }))
}

const TAGLINE = "Bun-native APIs you own"
const SITE = "bunnyts.bonafe.org"

type RGB = readonly [number, number, number]

const WHITE: RGB = [255, 255, 255]
const BLOOD: RGB = [255, 26, 43]
const MUTED: RGB = [138, 134, 126]
const RULE: RGB = [58, 56, 52]

const ANSI_256 = { white: 231, blood: 197, muted: 245, rule: 238 } as const

export type ColorDepth = "none" | "16" | "256" | "truecolor"

export function detectColorDepth(
  env: NodeJS.ProcessEnv = process.env,
  colorEnabled = true,
): ColorDepth {
  if (!colorEnabled) return "none"
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== "") return "none"
  if (env.TERM === "dumb") return "none"
  const ct = (env.COLORTERM ?? "").toLowerCase()
  if (ct === "truecolor" || ct === "24bit") return "truecolor"
  const term = (env.TERM ?? "").toLowerCase()
  if (
    term.includes("256color") ||
    term.includes("kitty") ||
    term.includes("ghostty") ||
    term.includes("wezterm") ||
    env.TERM_PROGRAM === "iTerm.app" ||
    env.TERM_PROGRAM === "Apple_Terminal" ||
    env.TERM_PROGRAM === "vscode" ||
    env.TERM_PROGRAM === "WarpTerminal"
  ) {
    return ct === "" && env.TERM_PROGRAM === "Apple_Terminal" ? "256" : "truecolor"
  }
  return "16"
}

type Tone = "white" | "blood" | "muted" | "rule"

const TRUECOLOR: Readonly<Record<Tone, RGB>> = {
  white: WHITE,
  blood: BLOOD,
  muted: MUTED,
  rule: RULE,
}

const ANSI_16: Readonly<Record<Tone, string>> = {
  white: "1;37",
  blood: "1;31",
  muted: "2",
  rule: "90",
}

function paint(text: string, tone: Tone, depth: ColorDepth, bold = false): string {
  if (depth === "none") return text
  const weight = bold ? "\x1b[1m" : ""
  if (depth === "truecolor") {
    const [r, g, b] = TRUECOLOR[tone]
    return `${weight}\x1b[38;2;${r};${g};${b}m${text}\x1b[0m`
  }
  if (depth === "256") return `${weight}\x1b[38;5;${ANSI_256[tone]}m${text}\x1b[0m`
  return `\x1b[${ANSI_16[tone]}m${text}\x1b[0m`
}

export interface BannerOptions {
  readonly json?: boolean
  readonly quiet?: boolean
  readonly color?: boolean
  readonly unicode?: boolean
  readonly stream?: NodeJS.WriteStream
  readonly depth?: ColorDepth
}

export function renderBanner(version: string, opts: BannerOptions = {}): string {
  const unicode =
    opts.unicode ??
    (process.env.TERM !== "dumb" &&
      (process.platform !== "win32" || Boolean(process.env.WT_SESSION)))
  const colorEnabled = opts.color ?? true
  const depth = opts.depth ?? detectColorDepth(process.env, colorEnabled)
  const glyph = (text: string): string => (unicode ? text : text.replaceAll("█", "#"))

  const rows = buildRows()
  const width = rows[0]!.name.length + rows[0]!.suffix.length

  const lines: string[] = [""]
  for (const row of rows) {
    lines.push(
      `  ${paint(glyph(row.name), "white", depth)}${paint(glyph(row.suffix), "blood", depth)}`,
    )
  }
  lines.push(`  ${paint((unicode ? "─" : "-").repeat(width), "rule", depth)}`)

  const dot = unicode ? "·" : "-"
  const versionText = `v${version}`
  const gap = Math.max(
    2,
    width - versionText.length - dot.length - TAGLINE.length - SITE.length - 2,
  )
  lines.push(
    `  ${paint(versionText, "blood", depth, true)} ${paint(dot, "rule", depth)} ${paint(TAGLINE, "muted", depth)}${" ".repeat(gap)}${paint(SITE, "white", depth)}`,
  )

  lines.push("")
  return `${lines.join("\n")}\n`
}

export function printBanner(version: string, opts: BannerOptions = {}): void {
  if (opts.json || opts.quiet) return
  if (process.env.CI) return
  if (process.env.BUNNY_NO_BANNER) return
  const stream = opts.stream ?? process.stderr
  if (!stream.isTTY && !process.stdout.isTTY) return

  const useColor = opts.color ?? (process.env.NO_COLOR === undefined && process.env.TERM !== "dumb")
  stream.write(renderBanner(version, { ...opts, color: useColor }))
}
