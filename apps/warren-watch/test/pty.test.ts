/**
 * The viewer in a real pseudo-terminal, read back through a terminal emulator: what a
 * person's terminal would show, including after the window is resized. The other tests
 * draw into a fake stream; this one goes through the kernel's terminal and its resize
 * signal. Pseudo-terminals from Bun do not resize on Windows, so it runs elsewhere.
 */
import { describe, expect, test } from "bun:test"
import { Unicode11Addon } from "@xterm/addon-unicode11"
import { Terminal } from "@xterm/headless"
import { cells } from "../src/bars.ts"

interface Pty {
  readonly terminal: { resize(columns: number, rows: number): void; write(data: string): void }
  readonly exited: Promise<number>
  kill(): void
}

async function start(
  columns: number,
  rows: number,
  args: readonly string[] = [],
  env: Record<string, string> = {},
) {
  const term = new Terminal({ cols: columns, rows, allowProposedApi: true })
  // Emoji are two cells wide, as in current terminals.
  term.loadAddon(new Unicode11Addon())
  term.unicode.activeVersion = "11"
  let bytes = 0
  let raw = ""
  const decoder = new TextDecoder()
  const inherited = { ...process.env }
  delete inherited["NO_COLOR"]
  delete inherited["FORCE_COLOR"]
  // In CI the drawing library writes only the last frame; this test is about a person's
  // terminal, so the child is not told it is in CI.
  for (const key of Object.keys(inherited)) {
    if (key === "CI" || key === "CONTINUOUS_INTEGRATION" || key.startsWith("CI_")) {
      delete inherited[key]
    }
  }
  let written = Promise.resolve()
  const proc = Bun.spawn(["bun", `${import.meta.dir}/demo.tsx`, ...args], {
    env: { ...inherited, TERM: "xterm-256color", ...env },
    terminal: {
      cols: columns,
      rows,
      data(_terminal: unknown, data: Uint8Array) {
        bytes += data.length
        raw += decoder.decode(data, { stream: true })
        written = written.then(() => new Promise<void>((done) => term.write(data, done)))
      },
    },
  } as never) as unknown as Pty
  const lines = async (): Promise<string[]> => {
    await written
    const buffer = term.buffer.active
    return Array.from(
      { length: term.rows },
      (_, y) => buffer.getLine(buffer.viewportY + y)?.translateToString(true) ?? "",
    )
  }
  const waitFor = async (needle: string | RegExp, ms = 20_000): Promise<string[]> => {
    const deadline = Date.now() + ms
    for (;;) {
      const now = await lines()
      const text = now.join("\n")
      if (typeof needle === "string" ? text.includes(needle) : needle.test(text)) return now
      if (Date.now() > deadline) throw new Error(`never on screen: ${needle}\n${text}`)
      await Bun.sleep(50)
    }
  }
  return {
    proc,
    term,
    lines,
    waitFor,
    bytes: () => bytes,
    raw: () => raw,
    async resize(c: number, r: number) {
      term.resize(c, r)
      proc.terminal.resize(c, r)
    },
  }
}

describe.skipIf(process.platform === "win32")("in a real terminal", () => {
  test("fills the window exactly, follows every resize, and gives the terminal back", async () => {
    const t = await start(100, 30)
    try {
      await t.waitFor("● live")
      expect(t.term.buffer.active.type).toBe("alternate")
      // Right after a resize the emulator still holds the old frame, reflowed; what
      // counts is the screen once the viewer has drawn for the new size.
      const fits = async (columns: number, rows: number, marker: string | RegExp) => {
        const deadline = Date.now() + 10_000
        for (;;) {
          const lines = await t.waitFor(marker)
          const widest = Math.max(...lines.map(cells))
          if (lines.length === rows && widest <= columns) return lines
          if (Date.now() > deadline) {
            throw new Error(
              `${columns}x${rows} never fitted (widest ${widest}):\n${lines.join("\n")}`,
            )
          }
          await Bun.sleep(50)
        }
      }
      await fits(100, 30, "q quit")

      // Wide: workers beside tasks, both borders on the last column.
      await t.resize(140, 36)
      const wide = await fits(140, 36, /Workers.*╮╭.*Tasks/)
      expect(cells(wide.find((l) => l.includes("Workers"))!)).toBe(140)

      // Narrow and short: no borders, workers in one line, the bar still there.
      await t.resize(44, 12)
      const narrow = await fits(44, 12, "workers 2/3 online")
      expect(narrow.join("\n")).not.toContain("╭")
      expect(narrow.join("\n")).toMatch(/build\s+running\s+[━╸─]{6}\s+\d+%/)

      await t.resize(30, 8)
      await fits(30, 8, "Terminal too small: 30×8")

      // Back to a normal size: the whole screen again, with nothing left over from before.
      await t.resize(100, 30)
      const back = await fits(100, 30, /╰─+╯\nq quit/)
      expect(back.join("\n")).not.toContain("too small")
      expect(back.filter((l) => l.includes("Bunny Warren"))).toHaveLength(1)

      // The detail screen is resized too.
      t.proc.terminal.write("\t")
      await Bun.sleep(200)
      t.proc.terminal.write("\r")
      await fits(100, 30, "esc back")
      await t.resize(60, 16)
      await fits(60, 16, /lines 1-\d+ of \d+\nesc back/)

      t.proc.terminal.write("q")
      expect(await t.proc.exited).toBe(0)
      await t.waitFor("left the viewer")
      // What was in the terminal before is back: the viewer's screen is gone.
      expect(t.term.buffer.active.type).toBe("normal")
      expect((await t.lines()).join("\n")).not.toContain("Bunny Warren")
    } finally {
      t.proc.kill()
    }
  }, 60_000)

  test("a moving bar costs a few cells per frame, not the whole screen", async () => {
    const perSecond = async (args: readonly string[]): Promise<number> => {
      const t = await start(120, 30, args)
      try {
        await t.waitFor("● live")
        await Bun.sleep(500)
        const before = t.bytes()
        await Bun.sleep(2000)
        return (t.bytes() - before) / 2
      } finally {
        t.proc.kill()
      }
    }
    const incremental = await perSecond([])
    const whole = await perSecond(["--full"])
    console.log(
      `bytes written per second while animating: ${Math.round(incremental)} incremental, ${Math.round(whole)} whole frames`,
    )
    expect(incremental).toBeGreaterThan(0)
    expect(incremental * 5).toBeLessThan(whole)
  }, 60_000)

  test("--inline leaves the last frame in the terminal instead of taking the window", async () => {
    const t = await start(100, 30, ["--inline", "--no-motion"])
    try {
      await t.waitFor("● live")
      expect(t.term.buffer.active.type).toBe("normal")
      t.proc.terminal.write("q")
      expect(await t.proc.exited).toBe(0)
      // The frame was as tall as the window, so the line printed after it pushed the title
      // into the scrollback; the rest is still there to read.
      expect((await t.waitFor("left the viewer")).join("\n")).toContain("Workers")
    } finally {
      t.proc.kill()
    }
  }, 60_000)

  test("NO_COLOR and FORCE_COLOR=0 give a screen without colour codes", async () => {
    const styles = async (env: Record<string, string>): Promise<number> => {
      const t = await start(100, 30, ["--no-motion"], env)
      try {
        await t.waitFor("● live")
        // oxlint-disable-next-line no-control-regex -- counts colour escape sequences
        return (t.raw().match(/\u001b\[[0-9;]*m/g) ?? []).length
      } finally {
        t.proc.kill()
      }
    }
    expect(await styles({})).toBeGreaterThan(50)
    expect(await styles({ NO_COLOR: "1" })).toBe(0)
    expect(await styles({ FORCE_COLOR: "0" })).toBe(0)
    // Empty means not set, and an explicit FORCE_COLOR wins.
    expect(await styles({ NO_COLOR: "" })).toBeGreaterThan(50)
    expect(await styles({ NO_COLOR: "1", FORCE_COLOR: "1" })).toBeGreaterThan(50)
  }, 60_000)
})
