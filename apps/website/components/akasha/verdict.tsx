"use client"

/** A candidate's verdict, as an icon and words: never as a color alone. */
import { Check, CircleDot, Minus, X } from "lucide-react"
import type { LabCandidate } from "@/lib/akasha/model"
import { useLab } from "./lab-context"

const ICONS = {
  original: CircleDot,
  "no-counterexample": Check,
  refuted: X,
  inconclusive: Minus,
} as const

export function Verdict({ candidate }: { readonly candidate: LabCandidate }) {
  const { copy } = useLab()
  const kind = candidate.strategy === "original" ? "original" : candidate.verdict
  const Icon = ICONS[kind]
  return (
    <span className="ak-verdict" data-kind={kind}>
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      {copy.verdicts[kind]}
    </span>
  )
}

/** `a (x) + b (y)` on several lines, so that long combinations can be read. */
export function CandidateName({ candidate }: { readonly candidate: LabCandidate }) {
  const { copy } = useLab()
  if (candidate.strategy === "original") return <span>{copy.verdicts.original}</span>
  if (candidate.strategy === "hypothesis") {
    return <code className="ak-name">{candidate.label.split("/").at(-1)}</code>
  }
  const counts = new Map<string, number>()
  for (const part of candidate.label.split(" + ")) counts.set(part, (counts.get(part) ?? 0) + 1)
  return (
    <code className="ak-name">
      {[...counts].map(([part, count]) => (
        <span key={part}>{count > 1 ? `${part} ×${count}` : part}</span>
      ))}
    </code>
  )
}
