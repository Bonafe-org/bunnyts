"use client"

/** The Akasha Lab: choose an example and a view. Both are in the address, so a view can be linked to. */
import { Segment } from "@heroui-pro/react/segment"
import { useSearchParams } from "next/navigation"
import { Suspense, useCallback, useEffect, useState } from "react"
import type { LabCopy } from "@/lib/akasha/copy/types"
import {
  type LabData,
  type LabScenario,
  type ScenarioId,
  type View,
  VIEWS,
} from "@/lib/akasha/model"
import { ExperimentView } from "./experiment-view"
import { LabProvider, useLab } from "./lab-context"
import { Pipeline } from "./pipeline"
import { PlaygroundView } from "./playground-view"
import { PolyglotView } from "./polyglot-view"
import { RefactoringView } from "./refactoring-view"
import { TreeView } from "./tree-view"

interface Selection {
  readonly example: ScenarioId
  readonly view: View
}

function readSelection(scenarios: readonly LabScenario[], params: URLSearchParams): Selection {
  return {
    example: (scenarios.find((s) => s.id === params.get("example")) ?? scenarios[0]!).id,
    view: VIEWS.find((view) => view === params.get("view")) ?? "playground",
  }
}

/** Its own component so that only this, not the whole lab, waits for the address. */
function AddressSync({ onChange }: { readonly onChange: (params: URLSearchParams) => void }) {
  const params = useSearchParams()
  useEffect(() => onChange(new URLSearchParams(params)), [params, onChange])
  return null
}

function CurrentView({
  view,
  scenario,
  polyglot,
  onSeeProposal,
}: {
  readonly view: View
  readonly scenario: LabScenario
  readonly polyglot: LabScenario
  readonly onSeeProposal: () => void
}) {
  // The key starts a view afresh for another example instead of keeping the last one's choices.
  switch (view) {
    case "playground":
      return <PlaygroundView key={scenario.id} scenario={scenario} />
    case "tree":
      return <TreeView key={scenario.id} scenario={scenario} />
    case "experiment":
      return <ExperimentView key={scenario.id} scenario={scenario} />
    case "polyglot":
      return <PolyglotView scenario={polyglot} />
    case "refactoring":
      return <RefactoringView key={scenario.id} scenario={scenario} onSeeProposal={onSeeProposal} />
  }
}

function LabBody({ data }: { readonly data: LabData }) {
  const { copy } = useLab()
  const { scenarios } = data
  const [selection, setSelection] = useState<Selection>(() =>
    readSelection(scenarios, new URLSearchParams()),
  )
  const followAddress = useCallback(
    (params: URLSearchParams) => setSelection(readSelection(scenarios, params)),
    [scenarios],
  )
  const update = (next: Partial<Selection>) => {
    const { example, view } = { ...selection, ...next }
    setSelection({ example, view })
    const params = new URLSearchParams({ example, view })
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`)
  }
  const scenario = scenarios.find((s) => s.id === selection.example) ?? scenarios[0]!
  const polyglot = scenarios.find((s) => s.id === "sum-squares") ?? scenario
  return (
    <>
      <Suspense>
        <AddressSync onChange={followAddress} />
      </Suspense>
      <div className="ak-examples" role="group" aria-label={copy.example}>
        {scenarios.map(({ id }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === scenario.id}
            onClick={() => update({ example: id })}
          >
            <strong>{copy.examples[id].title}</strong>
            <span>{copy.examples[id].text}</span>
          </button>
        ))}
      </div>
      <section className="ak-section">
        <Segment
          aria-label={copy.view}
          className="ak-segment"
          selectedKey={selection.view}
          onSelectionChange={(key) =>
            update({ view: VIEWS.find((view) => view === key) ?? "playground" })
          }
        >
          {VIEWS.map((view) => (
            <Segment.Item key={view} id={view}>
              {copy.views[view]}
            </Segment.Item>
          ))}
        </Segment>
        <h2 className="sr-only">{copy.views[selection.view]}</h2>
        {copy.engineLanguage ? <p className="ak-note">{copy.engineLanguage}</p> : null}
        <CurrentView
          view={selection.view}
          scenario={scenario}
          polyglot={polyglot}
          onSeeProposal={() => {
            const withOne = scenarios.find((s) => s.proposal !== undefined)
            if (withOne) update({ example: withOne.id })
          }}
        />
      </section>
      <Pipeline scenario={scenario} />
    </>
  )
}

export function Lab({
  data,
  copy,
  tag,
}: {
  readonly data: LabData
  readonly copy: LabCopy
  readonly tag: string
}) {
  return (
    <LabProvider copy={copy} tag={tag} palette={data.palette}>
      <LabBody data={data} />
    </LabProvider>
  )
}
