"use client"

/** One function in several languages: how long each takes, and how much of that is the way there and back. */
import { Segment } from "@heroui-pro/react/segment"
import { useState } from "react"
import type { LabCandidate, LabMeasurement, LabScenario } from "@/lib/akasha/model"
import { CodeView } from "./code-text"
import { useLab } from "./lab-context"

const FILTERS = ["all", "ffi", "wasm", "process"] as const
type Filter = (typeof FILTERS)[number]

const LANGUAGES: Readonly<Record<LabCandidate["language"], string>> = {
  typescript: "TypeScript",
  javascript: "JavaScript",
  rust: "Rust",
  c: "C",
  cpp: "C++",
  blood: "Blood",
}

function Cost({
  measurement: { callNs, kernelNs },
  largest,
}: {
  readonly measurement: LabMeasurement
  readonly largest: number
}) {
  const part = (ns: number) => ({ width: `${((ns / largest) * 100).toFixed(2)}%` })
  return (
    <span className="ak-plot" data-stacked="">
      {kernelNs === undefined ? (
        <span className="ak-plot-bar" data-original="" style={part(callNs)} />
      ) : (
        <>
          <span className="ak-plot-bar" style={part(kernelNs)} />
          <span className="ak-plot-bar" data-crossing="" style={part(callNs - kernelNs)} />
        </>
      )}
    </span>
  )
}

export function PolyglotView({ scenario }: { readonly scenario: LabScenario }) {
  const { copy, format, palette } = useLab()
  const words = copy.polyglot
  const [filter, setFilter] = useState<Filter>("all")
  const shown = scenario.candidates.filter(
    (c) => c.measurement && (filter === "all" || c.backend === filter || c.backend === "bun"),
  )
  const [selected, setSelected] = useState(shown[1]?.id)
  const chosen = shown.find((c) => c.id === selected) ?? shown[0]
  const largest = Math.max(1, ...shown.map((c) => c.measurement?.callNs ?? 0))
  return (
    <div className="ak-stack">
      <p>{words.text}</p>
      <Segment
        aria-label={words.filter}
        className="ak-segment"
        selectedKey={filter}
        onSelectionChange={(key) => setFilter(FILTERS.find((option) => option === key) ?? "all")}
      >
        {FILTERS.map((option) => (
          <Segment.Item key={option} id={option}>
            {words[option]}
          </Segment.Item>
        ))}
      </Segment>
      <p className="ak-legend">
        <span>{words.kernel}</span>
        <span data-crossing="">{words.crossing}</span>
        <span data-original="">{words.unsplit}</span>
      </p>
      <table className="ak-table">
        <thead>
          <tr>
            <th scope="col">{words.implementation}</th>
            <th scope="col" className="ak-wide" aria-hidden="true" />
            <th scope="col">{words.perCall}</th>
            <th scope="col">{words.kernel}</th>
            <th scope="col">{words.coldStart}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((candidate) => {
            const { measurement } = candidate
            if (measurement === undefined) return null
            const { callNs, kernelNs, coldStartMs } = measurement
            return (
              <tr key={candidate.id} data-selected={candidate === chosen || undefined}>
                <th scope="row">
                  <button
                    type="button"
                    aria-pressed={candidate === chosen}
                    onClick={() => setSelected(candidate.id)}
                  >
                    {LANGUAGES[candidate.language]}
                    {candidate.backend === "bun" ? null : (
                      <span className="ak-note">{words[candidate.backend]}</span>
                    )}
                  </button>
                </th>
                <td className="ak-wide" aria-hidden="true">
                  <Cost measurement={measurement} largest={largest} />
                </td>
                <td className="ak-number">{format.time(callNs)}</td>
                <td className="ak-number">
                  {kernelNs === undefined ? "—" : format.time(kernelNs)}
                </td>
                <td className="ak-number">{format.time(coldStartMs * 1e6)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p>{words.note}</p>
      {chosen ? (
        <CodeView
          code={chosen.code}
          palette={palette}
          title={`${words.source} · ${LANGUAGES[chosen.language]}`}
        />
      ) : null}
    </div>
  )
}
