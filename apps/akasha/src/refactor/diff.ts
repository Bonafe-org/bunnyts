/** A unified diff of two texts, for people to review and for a hash that names the change. */

interface Line {
  readonly kind: " " | "-" | "+"
  readonly text: string
}

/** Lines of both texts in order, found with the longest common subsequence of what differs. */
function compareLines(before: readonly string[], after: readonly string[]): Line[] {
  let head = 0
  while (head < before.length && head < after.length && before[head] === after[head]) head++
  let tail = 0
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail++
  }
  const a = before.slice(head, before.length - tail)
  const b = after.slice(head, after.length - tail)
  const width = b.length + 1
  const common = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i * width + j] =
        a[i] === b[j]
          ? common[(i + 1) * width + j + 1]! + 1
          : Math.max(common[(i + 1) * width + j]!, common[i * width + j + 1]!)
    }
  }
  const lines: Line[] = before.slice(0, head).map((text) => ({ kind: " ", text }))
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push({ kind: " ", text: a[i++]! })
      j++
    } else if (
      j >= b.length ||
      (i < a.length && common[(i + 1) * width + j]! >= common[i * width + j + 1]!)
    ) {
      lines.push({ kind: "-", text: a[i++]! })
    } else lines.push({ kind: "+", text: b[j++]! })
  }
  for (const text of before.slice(before.length - tail)) lines.push({ kind: " ", text })
  return lines
}

const NO_NEWLINE = "\n\\ No newline at end of file"

/** A last line without a line break is marked the way `diff` and `git` mark it. */
function linesOf(text: string): string[] {
  const lines = text.split("\n")
  const last = lines.pop()!
  return last === "" ? lines : [...lines, last + NO_NEWLINE]
}

/** Empty when the texts are equal. */
export function unifiedDiff(path: string, before: string, after: string, context = 3): string {
  if (before === after) return ""
  const lines = compareLines(linesOf(before), linesOf(after))
  const near = lines.map((_, i) =>
    lines.slice(Math.max(0, i - context), i + context + 1).some((line) => line.kind !== " "),
  )
  const out = [`--- a/${path}`, `+++ b/${path}`]
  let oldLine = 1
  let newLine = 1
  for (let i = 0; i < lines.length;) {
    if (!near[i]) {
      oldLine++
      newLine++
      i++
      continue
    }
    let end = i
    while (end < lines.length && near[end]) end++
    const hunk = lines.slice(i, end)
    const oldCount = hunk.filter((line) => line.kind !== "+").length
    const newCount = hunk.filter((line) => line.kind !== "-").length
    out.push(`@@ -${oldLine},${oldCount} +${newLine},${newCount} @@`)
    out.push(...hunk.map((line) => line.kind + line.text))
    oldLine += oldCount
    newLine += newCount
    i = end
  }
  return `${out.join("\n")}\n`
}
