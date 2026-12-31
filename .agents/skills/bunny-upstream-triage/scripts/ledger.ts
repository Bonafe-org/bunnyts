/** Reads `docs/upstream.md`: which upstream commits are decided, and which still need work. */

export type LedgerClass = "ported" | "adapted" | "declined" | "pending"

export interface LedgerRow {
  /** Short upstream SHA, as the ledger writes it. */
  readonly sha: string
  /** `a`, `b`, … when the commit was split. */
  readonly part?: string
  readonly class: LedgerClass
  /** The BunnyTS commit that carries it, when there is one. */
  readonly commit?: string
  /** The notes name a condition for reading the commit again. */
  readonly readAgain: boolean
}

/**
 * - `new`: no row of its own; a mention in another row's notes does not count.
 * - `pending`: at least one part waits for an answer.
 * - `accepted`: every part is decided, and at least one accepted part is not in BunnyTS yet.
 * - `settled`: nothing left to do.
 */
export type CommitState = "new" | "pending" | "accepted" | "settled"

/** An open pull request or a branch, as far as finding a commit in it needs. */
export interface WorkInProgress {
  readonly label: string
  readonly text: string
}

/** Days a commit may stay pending (ADR 0002). */
export const MAX_PENDING_DAYS = 30

const ROW = /^\|\s*`([0-9a-f]{7,40})`(?:\s*\(([a-z])\))?\s*\|/
const CLASSES: ReadonlySet<string> = new Set(["ported", "adapted", "declined", "pending"])

export function parseLedger(ledger: string): LedgerRow[] {
  const rows: LedgerRow[] = []
  for (const line of ledger.split("\n")) {
    const [, sha, part] = ROW.exec(line) ?? []
    if (!sha) continue
    const cells = line.split(/(?<!\\)\|/).map((cell) => cell.trim())
    const kind = cells[3]
    // The "BunnyTS-only changes" table starts with a SHA too, and has no class.
    if (kind === undefined || !CLASSES.has(kind)) continue
    const commit = /`([0-9a-f]{7,40})`/.exec(cells[4] ?? "")?.[1]
    rows.push({
      sha,
      ...(part !== undefined && { part }),
      class: kind as LedgerClass,
      ...(commit !== undefined && { commit }),
      readAgain: /\bread again\b/i.test(cells[5] ?? ""),
    })
  }
  return rows
}

export function rowsFor(rows: readonly LedgerRow[], sha: string): LedgerRow[] {
  return rows.filter((row) => sha.startsWith(row.sha))
}

export function commitState(own: readonly LedgerRow[]): CommitState {
  if (own.length === 0) return "new"
  if (own.some((row) => row.class === "pending")) return "pending"
  const accepted = own.filter((row) => row.class !== "declined")
  return accepted.some((row) => row.commit === undefined) ? "accepted" : "settled"
}

export function isOverdue(state: CommitState, committed: string, today: Date): boolean {
  if (state !== "pending") return false
  return today.getTime() - Date.parse(committed) > MAX_PENDING_DAYS * 86_400_000
}

/** Open work that names the commit: porting it again would duplicate that. */
export function workOn(sha: string, work: readonly WorkInProgress[]): string[] {
  return work.filter((item) => item.text.includes(sha.slice(0, 7))).map((item) => item.label)
}
