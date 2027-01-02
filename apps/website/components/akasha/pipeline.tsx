"use client"

/** The six steps of an experiment, each with what it came to in the chosen example. */
import { Stepper } from "@heroui-pro/react/stepper"
import { useState } from "react"
import { type LabScenario, PIPELINE, type PipelineStep } from "@/lib/akasha/model"
import { useLab } from "./lab-context"

function useFacts({
  candidates,
  opportunities,
  searchSpace,
  cases,
  blocks,
  recommendation,
  proposal,
}: LabScenario): Readonly<Record<PipelineStep, readonly (readonly [string, string])[]>> {
  const { copy, format } = useLab()
  const { facts } = copy.pipeline
  const others = candidates.filter((c) => c.strategy !== "original")
  const count = (test: (c: (typeof others)[number]) => boolean) =>
    format.integer(others.filter(test).length)
  return {
    analyze: [[facts.places, format.integer(opportunities.length)]],
    generate: [
      [facts.space, format.integer(searchSpace)],
      [facts.tried, format.integer(others.length)],
    ],
    validate: [
      [facts.inputs, format.integer(cases)],
      [facts.survived, count((c) => c.verdict === "no-counterexample")],
      [facts.refuted, count((c) => c.verdict === "refuted")],
    ],
    measure: [
      [facts.measured, count((c) => c.measurement !== undefined)],
      [facts.blocks, format.integer(blocks)],
    ],
    decide: [[copy.experiment.decision, copy.experiment.kinds[recommendation.kind]]],
    propose: [[facts.proposal, proposal ? facts.yes : facts.no]],
  }
}

export function Pipeline({ scenario }: { readonly scenario: LabScenario }) {
  const { copy } = useLab()
  const words = copy.pipeline
  const [current, setCurrent] = useState(0)
  const step = PIPELINE[current] ?? "analyze"
  const facts = useFacts(scenario)[step]
  return (
    <section className="ak-section">
      <h2>{words.title}</h2>
      <p>{words.hint}</p>
      <Stepper className="ak-stepper" currentStep={current} onStepChange={setCurrent}>
        {PIPELINE.map((name) => (
          <Stepper.Step key={name}>
            <Stepper.Indicator />
            <Stepper.Content>
              <Stepper.Title>{words.steps[name].title}</Stepper.Title>
            </Stepper.Content>
            <Stepper.Separator />
          </Stepper.Step>
        ))}
      </Stepper>
      <div className="ak-step" aria-live="polite">
        <h3>{words.steps[step].title}</h3>
        <p>{words.steps[step].text}</p>
        <dl className="ak-facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
