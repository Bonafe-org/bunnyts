/** A terminal that can be resized, for drawing the viewer at any size in tests. */
import { EventEmitter } from "node:events"
import { render } from "ink"
import type { ReactElement } from "react"

class Screen extends EventEmitter {
  isTTY = true
  frame = ""
  constructor(
    public columns: number,
    public rows: number,
  ) {
    super()
  }
  write = (frame: string, done?: () => void): boolean => {
    // An empty write is Ink asking to be told when everything before it is out.
    if (frame !== "") this.frame = frame
    done?.()
    return true
  }
}

class Keys extends EventEmitter {
  isTTY = true
  #data: string | null = null
  write = (data: string): void => {
    this.#data = data
    this.emit("readable")
    this.emit("data", data)
  }
  read = (): string | null => {
    const data = this.#data
    this.#data = null
    return data
  }
  setEncoding(): void {}
  setRawMode(): void {}
  resume(): void {}
  pause(): void {}
  ref(): void {}
  unref(): void {}
}

export interface Terminal {
  /** The screen without colour codes, one string per row. */
  lines(): string[]
  text(): string
  /** The screen with its colour codes. */
  raw(): string
  resize(columns: number, rows: number): Promise<void>
  press(key: string, waitMs?: number): Promise<string>
  /** Waits until the screen shows `needle`; fails if it never does. */
  waitFor(needle: string | RegExp, ms?: number): Promise<string>
  unmount(): void
  /** Settles when the app leaves by itself. */
  readonly exited: Promise<unknown>
}

// oxlint-disable-next-line no-control-regex -- strips terminal escape sequences
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g

export function terminal(tree: ReactElement, columns = 100, rows = 30): Terminal {
  const screen = new Screen(columns, rows)
  const keys = new Keys()
  const ink = render(tree, {
    stdout: screen as unknown as NodeJS.WriteStream,
    stdin: keys as unknown as NodeJS.ReadStream,
    debug: true,
    exitOnCtrlC: false,
    patchConsole: false,
  })
  const text = (): string => screen.frame.replace(ANSI, "")
  return {
    text,
    raw: () => screen.frame,
    lines: () => text().split("\n"),
    async resize(c, r) {
      screen.columns = c
      screen.rows = r
      screen.emit("resize")
      await Bun.sleep(40)
    },
    async press(key, waitMs = 40) {
      keys.write(key)
      await Bun.sleep(waitMs)
      return text()
    },
    async waitFor(needle, ms = 5000) {
      const deadline = Date.now() + ms
      const found = (): boolean =>
        typeof needle === "string" ? text().includes(needle) : needle.test(text())
      while (!found()) {
        if (Date.now() > deadline) throw new Error(`never on screen: ${needle}\n${text()}`)
        await Bun.sleep(10)
      }
      return text()
    },
    unmount: () => ink.unmount(),
    exited: ink.waitUntilExit(),
  }
}
