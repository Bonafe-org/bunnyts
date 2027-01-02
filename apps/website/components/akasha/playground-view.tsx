"use client"

/** The original beside each candidate, what was found out about it, and an input to try on both. */
import { Button, TextArea } from "@heroui/react"
import { useState } from "react"
import { fill } from "@/lib/i18n/paths"
import type { LabCandidate, LabOpportunity, LabScenario } from "@/lib/akasha/model"
import { type Trial, tryInput } from "@/lib/akasha/try-input"
import { CodeView } from "./code-text"
import { useLab } from "./lab-context"
import { CandidateName, Verdict } from "./verdict"

/** The one to start with: the recommended, else one that was refuted with an example, else any. */
function firstChoice({ candidates, recommendation }: LabScenario): string | undefined {
  const others = candidates.filter((c) => c.strategy !== "original")
  const choice =
    others.find((c) => c.id === recommendation.candidateId) ??
    others.find((c) => c.counterexample !== undefined) ??
    others[0]
  return choice?.id
}

/** Measured and refuted ones first; the rest of a long search only fills the list. */
function worthShowing(scenario: LabScenario): readonly LabCandidate[] {
  const others = scenario.candidates.filter((c) => c.strategy !== "original")
  return others.length <= 10
    ? others
    : others.filter((c) => c.measurement !== undefined || c.verdict !== "no-counterexample")
}

function placesByRule({
  opportunities,
}: LabScenario): (readonly [string, readonly LabOpportunity[]])[] {
  const ids = [...new Set(opportunities.map((o) => o.ruleId))]
  return ids.map((id) => [id, opportunities.filter((o) => o.ruleId === id)] as const)
}

function TryInput({
  scenario,
  candidate,
}: {
  readonly scenario: LabScenario
  readonly candidate: LabCandidate
}) {
  const { copy } = useLab()
  const words = copy.playground
  const [input, setInput] = useState(scenario.sampleInput)
  const [trial, setTrial] = useState<Trial>()
  const original = scenario.candidates.find((c) => c.strategy === "original")?.script
  const { script } = candidate
  if (original === undefined || script === undefined) return <p>{words.notInBrowser}</p>
  return (
    <section className="ak-try">
      <h3>{words.tryTitle}</h3>
      <p>{words.tryText}</p>
      <TextArea
        aria-label={words.tryLabel}
        className="ak-try-input"
        maxLength={5000}
        rows={2}
        spellCheck={false}
        value={input}
        onChange={(event) => {
          setInput(event.target.value)
          setTrial(undefined)
        }}
      />
      <div className="ak-actions">
        <Button onPress={() => setTrial(tryInput(original, script, input))}>{words.run}</Button>
        <Button
          variant="ghost"
          onPress={() => {
            setInput(scenario.sampleInput)
            setTrial(undefined)
          }}
        >
          {words.reset}
        </Button>
      </div>
      <div aria-live="polite">
        {trial?.valid === false ? <p className="ak-problem">{words.invalid}</p> : null}
        {trial?.valid ? (
          <>
            <p className="ak-verdict" data-kind={trial.same ? "no-counterexample" : "refuted"}>
              {trial.same ? words.same : words.different}
            </p>
            <dl className="ak-facts">
              <dt>{words.expected}</dt>
              <dd>
                <code>{trial.original}</code>
              </dd>
              <dt>{words.actual}</dt>
              <dd>
                <code>{trial.candidate}</code>
              </dd>
            </dl>
          </>
        ) : null}
      </div>
    </section>
  )
}

function Findings({
  scenario,
  candidate,
}: {
  readonly scenario: LabScenario
  readonly candidate: LabCandidate
}) {
  const { copy, format } = useLab()
  const words = copy.playground
  const { counterexample, reason, constraints } = candidate
  return (
    <section>
      <h3>
        <Verdict candidate={candidate} />
      </h3>
      {candidate.verdict === "no-counterexample" ? (
        <p>
          {fill(words.noDifference, {
            cases: format.integer(candidate.cases),
            seed: scenario.seed,
          })}
        </p>
      ) : (
        <p>{words.refuted}</p>
      )}
      {reason ? <p>{reason}</p> : null}
      {counterexample ? (
        <dl className="ak-facts">
          <dt>{words.input}</dt>
          <dd>
            <code>{counterexample.input}</code>
          </dd>
          <dt>{words.expected}</dt>
          <dd>
            <code>{counterexample.expected}</code>
          </dd>
          <dt>{words.actual}</dt>
          <dd>
            <code>{counterexample.actual}</code>
          </dd>
        </dl>
      ) : null}
      {constraints.length > 0 ? (
        <details>
          <summary>{words.limits}</summary>
          <ul>
            {constraints.map((constraint) => (
              <li key={constraint}>{constraint}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  )
}

export function PlaygroundView({ scenario }: { readonly scenario: LabScenario }) {
  const { copy, palette } = useLab()
  const words = copy.playground
  const [selectedId, setSelectedId] = useState(() => firstChoice(scenario))
  const shown = worthShowing(scenario)
  const candidate = shown.find((c) => c.id === selectedId) ?? shown[0]
  return (
    <div className="ak-stack">
      <div className="ak-choices" role="group" aria-label={words.candidates}>
        {shown.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={option.id === candidate?.id}
            onClick={() => setSelectedId(option.id)}
          >
            <CandidateName candidate={option} />
            <Verdict candidate={option} />
          </button>
        ))}
      </div>
      <div className="ak-columns">
        <CodeView
          code={scenario.source}
          palette={palette}
          title={`${words.original} · ${scenario.file.split("/").at(-1)}`}
          marks={scenario.opportunities.map(({ range }) => ({
            start: range.start,
            end: range.end,
            tone: "found",
          }))}
        />
        {candidate ? (
          <CodeView
            code={candidate.code}
            palette={palette}
            title={candidate.label.split("/").slice(-2).join("/")}
          />
        ) : null}
      </div>
      <div className="ak-columns">
        <section>
          <h3>{words.found}</h3>
          {scenario.opportunities.length === 0 ? <p>{words.nothingFound}</p> : null}
          <ul className="ak-found">
            {placesByRule(scenario).map(([ruleId, places]) => (
              <li key={ruleId}>
                <code>
                  {ruleId}
                  {places.length > 1 ? ` ×${places.length}` : ""}
                </code>
                <p>{places[0]?.summary}</p>
                <details>
                  <summary>{words.requires}</summary>
                  <ul>
                    {places[0]?.preconditions.map((precondition) => (
                      <li key={precondition}>{precondition}</li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        </section>
        {candidate ? (
          <div className="ak-stack">
            <Findings scenario={scenario} candidate={candidate} />
            <TryInput key={candidate.id} scenario={scenario} candidate={candidate} />
          </div>
        ) : null}
      </div>
    </div>
  )
}
