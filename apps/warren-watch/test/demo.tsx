/**
 * The viewer with made-up data that keeps changing: a way to look at the screen, and to
 * resize it, without a Warren to connect to.
 *
 *   bun test/demo.tsx [--no-emoji] [--no-motion] [--inline]
 */
import "../src/colour.ts"
import { render } from "ink"
import { App, type Snapshot } from "../src/ui.tsx"
import { fixture } from "./fixture.ts"

const f = fixture(8, 12)
// The fixture's clock is fixed; move the running attempts to now so their timers read well.
const startedAt = new Date(Date.now() - 42_000).toISOString()
const tasks = new Map(
  [...f.view.tasks].map(([id, t]) => [
    id,
    t.state === "running" ? { ...t, attempts: t.attempts.map((a) => ({ ...a, startedAt })) } : t,
  ]),
)
let snap: Snapshot = {
  ...f.snap,
  view: { ...f.view, tasks },
  status: { kind: "catching_up", events: 12 },
}
const listeners = new Set<() => void>()
const changed = (): void => {
  for (const l of listeners) l()
}
let percent = 45
setTimeout(() => {
  snap = { ...snap, status: { kind: "live" } }
  changed()
}, 600)
setInterval(() => {
  percent = percent >= 100 ? 0 : Math.min(100, percent + 3)
  const next = new Map(snap.view.tasks)
  const id = f.taskIds[1]!
  next.set(id, {
    ...next.get(id)!,
    percent,
    message: `compiling module ${Math.round(percent * 0.3)} of 30`,
  })
  snap = { ...snap, view: { ...snap.view, tasks: next } }
  changed()
}, 400)

const has = (flag: string): boolean => process.argv.includes(flag)
const ink = render(
  <App
    store={{
      get: () => snap,
      subscribe: (l) => {
        listeners.add(l)
        return () => listeners.delete(l)
      },
    }}
    title="Demo (demo)"
    emoji={!has("--no-emoji")}
    motion={!has("--no-motion")}
  />,
  { exitOnCtrlC: false, alternateScreen: !has("--inline"), incrementalRendering: !has("--full") },
)
await ink.waitUntilExit()
console.log("left the viewer")
process.exit(0)
