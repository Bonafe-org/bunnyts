/** What fits in a terminal of a given size. Pure, so every size can be tested. */

export const MIN_COLUMNS = 40
export const MIN_ROWS = 10

export interface TaskColumns {
  readonly id: boolean
  readonly kind: number
  /** Cells of the progress bar; the percentage takes 5 more. */
  readonly bar: number
  /** Attempt number and worker. */
  readonly meta: boolean
  readonly time: boolean
}

export interface EventColumns {
  readonly seq: boolean
  readonly actor: boolean
  readonly type: boolean
}

export interface WorkerColumns {
  readonly id: boolean
  readonly name: number
  readonly labels: boolean
  readonly connection: boolean
}

export interface Layout {
  /** Below the minimum: only a message is drawn. */
  readonly tooSmall: boolean
  readonly bordered: boolean
  /** Workers beside tasks instead of above them. */
  readonly sideBySide: boolean
  /** The line of totals under the title. */
  readonly totals: boolean
  /** Workers as a few words in the totals line or title instead of a panel. */
  readonly workersCollapsed: boolean
  /** A blank line above each panel (only without borders). */
  readonly gap: boolean
  readonly workerRows: number
  readonly taskRows: number
  readonly feedRows: number
  /** Cells of text inside a panel as wide as the terminal. */
  readonly inner: number
  /** Outer width of the workers panel when it is beside the tasks. */
  readonly workersWidth: number
  readonly task: TaskColumns
  readonly event: EventColumns
  readonly worker: WorkerColumns
}

const clamp = (n: number, low: number, high: number): number =>
  Math.max(low, Math.min(Math.max(low, high), n))

function taskColumns(width: number): TaskColumns {
  if (width >= 108) return { id: true, kind: 14, bar: 14, meta: true, time: true }
  if (width >= 78) return { id: true, kind: 12, bar: 10, meta: true, time: true }
  if (width >= 58) return { id: true, kind: 10, bar: 8, meta: false, time: true }
  return { id: false, kind: 10, bar: 6, meta: false, time: false }
}

function workerColumns(width: number): WorkerColumns {
  if (width >= 96) return { id: true, name: 22, labels: true, connection: true }
  if (width >= 70) return { id: true, name: 20, labels: true, connection: false }
  if (width >= 44) return { id: false, name: 16, labels: true, connection: false }
  return { id: false, name: 14, labels: false, connection: false }
}

export function layout(
  columns: number,
  rows: number,
  counts: { readonly workers: number; readonly tasks: number },
): Layout {
  const tooSmall = columns < MIN_COLUMNS || rows < MIN_ROWS
  const bordered = columns >= 60 && rows >= 24
  const sideBySide = bordered && columns >= 120
  const totals = rows >= 12
  const workersCollapsed = rows < 22
  const gap = !bordered && rows >= 20
  const inner = Math.max(1, columns - (bordered ? 4 : 0))
  const workersWidth = sideBySide ? clamp(Math.floor(columns * 0.36), 44, 60) : columns

  const chrome = 1 + (totals ? 1 : 0) + 1
  // Title and, with borders, the bottom edge. The title sits on the top edge.
  const frame = bordered ? 2 : 1
  const stacks = sideBySide ? 2 : workersCollapsed ? 2 : 3
  const body = Math.max(2, rows - chrome - stacks * (frame + (gap ? 1 : 0)))

  let workerRows: number
  let taskRows: number
  let feedRows: number
  if (sideBySide) {
    // One row of panels shared by workers and tasks, then the feed.
    const wanted = Math.max(counts.workers, counts.tasks, 1)
    taskRows = clamp(wanted, 3, Math.max(3, Math.floor(body * 0.45)))
    workerRows = taskRows
    feedRows = Math.max(1, body - taskRows)
  } else {
    workerRows = workersCollapsed ? 0 : clamp(counts.workers, 1, rows >= 32 ? 6 : 3)
    taskRows = clamp(counts.tasks, 1, Math.max(2, Math.floor((body - workerRows) * 0.45)))
    feedRows = Math.max(1, body - workerRows - taskRows)
  }

  const taskWidth = sideBySide ? columns - workersWidth - 4 : inner
  return {
    tooSmall,
    bordered,
    sideBySide,
    totals,
    workersCollapsed,
    gap,
    workerRows,
    taskRows,
    feedRows,
    inner,
    workersWidth,
    task: taskColumns(taskWidth),
    event: { seq: inner >= 96, actor: inner >= 66, type: inner >= 88 },
    worker: workerColumns(sideBySide ? workersWidth - 4 : inner),
  }
}

/** Rows the main screen takes with this layout: never more than the terminal has. */
export function usedRows(l: Layout): number {
  const chrome = 1 + (l.totals ? 1 : 0) + 1
  const frame = (l.bordered ? 2 : 1) + (l.gap ? 1 : 0)
  if (l.sideBySide) return chrome + 2 * frame + l.taskRows + l.feedRows
  const stacks = l.workersCollapsed ? 2 : 3
  return chrome + stacks * frame + l.workerRows + l.taskRows + l.feedRows
}
