"use client"

/** Code from the recording, with parts of it marked by their position in the text. */
import type { CSSProperties } from "react"
import type { CodeText, TokenColor } from "@/lib/akasha/model"

export interface CodeMark {
  readonly start: number
  readonly end: number
  readonly tone: "found" | "selected"
}

interface Piece {
  readonly text: string
  readonly start: number
  readonly tone?: CodeMark["tone"]
}

/** Cuts a token where a mark starts or ends. The last mark over a place wins. */
function cut(text: string, start: number, marks: readonly CodeMark[]): readonly Piece[] {
  const end = start + text.length
  const edges = new Set([start, end])
  for (const mark of marks) {
    if (mark.start > start && mark.start < end) edges.add(mark.start)
    if (mark.end > start && mark.end < end) edges.add(mark.end)
  }
  const points = [...edges].sort((a, b) => a - b)
  return points.slice(0, -1).map((from, index) => {
    const to = points[index + 1] ?? end
    const tone = marks.filter((mark) => mark.start <= from && mark.end >= to).at(-1)?.tone
    return { text: text.slice(from - start, to - start), start: from, ...(tone && { tone }) }
  })
}

const styleOf = (color: TokenColor | undefined): CSSProperties | undefined =>
  color && ({ "--shiki-dark": color.dark, "--shiki-light": color.light } as CSSProperties)

export function CodeView({
  code,
  palette,
  title,
  marks = [],
  onPick,
}: {
  readonly code: CodeText
  readonly palette: readonly TokenColor[]
  readonly title: string
  readonly marks?: readonly CodeMark[]
  /** Called with a position in the text when a reader clicks it. */
  readonly onPick?: (offset: number) => void
}) {
  let offset = 0
  const lines = code.map((tokens) => {
    const pieces = tokens.flatMap(([text, color]) => {
      const start = offset
      offset += text.length
      return cut(text, start, marks).map((piece) => ({ ...piece, color: palette[color] }))
    })
    offset += 1 // the line break
    return pieces
  })
  return (
    <figure className="ak-code">
      <figcaption>{title}</figcaption>
      {/* The tree beside it does the same from the keyboard. */}
      <div
        className="code-block"
        data-pick={onPick ? "" : undefined}
        onClick={(event) => {
          const target =
            event.target instanceof HTMLElement ? event.target.dataset["at"] : undefined
          if (target !== undefined) onPick?.(Number(target))
        }}
      >
        {/* Scrolls sideways, so it has to be reachable from the keyboard. */}
        <pre tabIndex={0} aria-label={title}>
          <code>
            {lines.map((pieces, index) => (
              <span key={index} className="line">
                {pieces.map((piece) => (
                  <span
                    key={piece.start}
                    style={styleOf(piece.color)}
                    data-at={piece.start}
                    data-tone={piece.tone}
                  >
                    {piece.text}
                  </span>
                ))}
              </span>
            ))}
          </code>
        </pre>
      </div>
    </figure>
  )
}
