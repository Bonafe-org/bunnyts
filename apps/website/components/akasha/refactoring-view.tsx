"use client"

/** A proposal's way from validated to applied and back. The diff is recorded; the steps are simulated. */
import { Button, Switch } from "@heroui/react"
import { Stepper } from "@heroui-pro/react/stepper"
import { useState } from "react"
import type { LabScenario } from "@/lib/akasha/model"
import { CodeView } from "./code-text"
import { useLab } from "./lab-context"

type State = "validated" | "approved" | "applied" | "rolled-back"
const STATES: readonly State[] = ["validated", "approved", "applied", "rolled-back"]

function Diff({ diff, title }: { readonly diff: string; readonly title: string }) {
  return (
    <figure className="ak-code">
      <figcaption>{title}</figcaption>
      <div className="code-block">
        <pre tabIndex={0} aria-label={title}>
          <code>
            {diff
              .trimEnd()
              .split("\n")
              .map((line, index) => {
                const change = /^(\+(?!\+\+ )|-(?!-- ))/.exec(line)?.[0]
                return (
                  <span key={index} className="line" data-change={change}>
                    {line}
                  </span>
                )
              })}
          </code>
        </pre>
      </div>
    </figure>
  )
}

export function RefactoringView({
  scenario,
  onSeeProposal,
}: {
  readonly scenario: LabScenario
  readonly onSeeProposal: () => void
}) {
  const { copy, palette } = useLab()
  const words = copy.refactoring
  const [state, setState] = useState<State>("validated")
  const [edited, setEdited] = useState(false)
  const [refusal, setRefusal] = useState<string>()
  const { proposal } = scenario
  if (proposal === undefined) {
    return (
      <div className="ak-stack">
        <p>{words.nothing}</p>
        <p>{scenario.recommendation.reason}</p>
        <div>
          <Button variant="outline" onPress={onSeeProposal}>
            {words.seeProposal}
          </Button>
        </div>
      </div>
    )
  }

  const move = (next: State) => {
    // The same two messages Akasha answers with when the file is not the one it knows.
    if (edited && next === "applied") {
      setRefusal(`${scenario.file} has changed since it was analyzed`)
    } else if (edited && next === "rolled-back") {
      setRefusal(`${scenario.file} was edited after the change was applied`)
    } else {
      setRefusal(undefined)
      setState(next)
    }
  }
  const next = {
    validated: { command: "approve", label: words.approve, to: "approved" },
    approved: { command: "apply", label: words.apply, to: "applied" },
    applied: { command: "rollback", label: words.rollback, to: "rolled-back" },
    "rolled-back": undefined,
  } as const satisfies Record<State, unknown>
  const step = next[state]

  return (
    <div className="ak-stack">
      <p>{words.simulated}</p>
      <Stepper currentStep={STATES.indexOf(state)} className="ak-stepper">
        {STATES.map((name) => (
          <Stepper.Step key={name}>
            <Stepper.Indicator />
            <Stepper.Content>
              <Stepper.Title>{words.states[name]}</Stepper.Title>
            </Stepper.Content>
            <Stepper.Separator />
          </Stepper.Step>
        ))}
      </Stepper>
      <div className="ak-actions">
        {step ? <Button onPress={() => move(step.to)}>{step.label}</Button> : null}
        <Button
          variant="ghost"
          onPress={() => {
            setState("validated")
            setEdited(false)
            setRefusal(undefined)
          }}
        >
          {words.restart}
        </Button>
        <Switch
          isSelected={edited}
          onChange={(value) => {
            setEdited(value)
            setRefusal(undefined)
          }}
        >
          <Switch.Content>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            {words.edited}
          </Switch.Content>
        </Switch>
      </div>
      {step ? (
        <p className="ak-command">
          <span>{words.command}</span>
          <code>
            akasha {step.command} {proposal.id}
          </code>
        </p>
      ) : null}
      <div aria-live="polite">
        {refusal ? (
          <p className="ak-problem">
            {words.conflict}: {refusal}
          </p>
        ) : null}
      </div>
      <div className="ak-columns">
        <Diff diff={proposal.diff} title={words.change} />
        <CodeView
          code={state === "applied" ? proposal.after : scenario.source}
          palette={palette}
          title={`${words.file} · ${scenario.file.split("/").at(-1)}`}
        />
      </div>
    </div>
  )
}
