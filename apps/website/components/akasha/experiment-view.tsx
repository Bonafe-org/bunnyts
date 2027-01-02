"use client"

/** What the run measured: a table whose rows are also the chart, the blocks behind it, and the decision. */
import { LineChart } from "@heroui-pro/react/line-chart"
import { Segment } from "@heroui-pro/react/segment"
import { Timeline } from "@heroui-pro/react/timeline"
import { type CSSProperties, useState } from "react"
import type { LabCandidate, LabMeasurement, LabScenario } from "@/lib/akasha/model"
import { useLab } from "./lab-context"
import { CandidateName, Verdict } from "./verdict"

const MEASURES = ["relative", "time", "memory"] as const
type Measure = (typeof MEASURES)[number]
type Measured = LabCandidate & { readonly measurement: LabMeasurement }

const isMeasured = (candidate: LabCandidate): candidate is Measured =>
  candidate.measurement !== undefined

/** Past twice the original's time, a row says so with an arrow and not with its length. */
const MAX_RELATIVE = 1

const percent = (value: number): string => `${(value * 100).toFixed(2)}%`

function RelativePlot({
  measurement,
  control,
  low,
  high,
}: {
  readonly measurement: LabMeasurement
  readonly control: { readonly low: number; readonly high: number }
  readonly low: number
  readonly high: number
}) {
  const at = (value: number) => percent((Math.min(value, high) - low) / (high - low))
  const width = (from: number, to: number) =>
    percent((Math.min(to, high) - Math.min(from, high)) / (high - low))
  const { relative } = measurement
  return (
    <span className="ak-plot" aria-hidden="true">
      <span
        className="ak-plot-noise"
        style={{ left: at(control.low), width: width(control.low, control.high) }}
      />
      <span className="ak-plot-zero" style={{ left: at(0) }} />
      {relative === undefined ? (
        <span className="ak-plot-dot" data-original="" style={{ left: at(0) }} />
      ) : relative.low > high ? (
        <span className="ak-plot-off">→</span>
      ) : (
        <>
          <span
            className="ak-plot-range"
            style={{ left: at(relative.low), width: width(relative.low, relative.high) }}
          />
          <span className="ak-plot-dot" style={{ left: at(relative.estimate) }} />
        </>
      )}
    </span>
  )
}

function Results({
  scenario,
  measured,
  selected,
  onSelect,
}: {
  readonly scenario: LabScenario
  readonly measured: readonly Measured[]
  readonly selected: string | undefined
  readonly onSelect: (id: string) => void
}) {
  const { copy, format } = useLab()
  const words = copy.experiment
  const [measure, setMeasure] = useState<Measure>("relative")
  const control = scenario.control ?? { low: 0, high: 0 }
  const ranges = measured.flatMap((c) => c.measurement.relative ?? [])
  const low = Math.min(0, control.low, ...ranges.map((r) => r.low)) - 0.02
  const high = Math.min(
    MAX_RELATIVE,
    Math.max(0.02, control.high, ...ranges.map((r) => r.high)) + 0.02,
  )
  const valueOf = ({ measurement }: Measured): number | undefined =>
    measure === "memory" ? measurement.allocatedBytes : measurement.callNs
  const largest = Math.max(1, ...measured.map((c) => valueOf(c) ?? 0))
  const textOf = (candidate: Measured): string => {
    const { relative } = candidate.measurement
    if (measure === "relative") {
      if (relative === undefined) return "0%"
      const [from, to] = [relative.low, relative.high].map(format.percent)
      return `${format.percent(relative.estimate)} [${from}, ${to}]`
    }
    const value = valueOf(candidate)
    if (value === undefined) return words.notMeasured
    return measure === "memory" ? format.bytes(value) : format.time(value)
  }
  return (
    <section className="ak-stack">
      <Segment
        aria-label={words.measure}
        className="ak-segment"
        selectedKey={measure}
        onSelectionChange={(key) =>
          setMeasure(MEASURES.find((option) => option === key) ?? "relative")
        }
      >
        {MEASURES.map((option) => (
          <Segment.Item key={option} id={option}>
            {words[option]}
          </Segment.Item>
        ))}
      </Segment>
      <table className="ak-table">
        <caption className="sr-only">{words.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{words.candidate}</th>
            <th scope="col" className="ak-wide" aria-hidden="true" />
            <th scope="col">{words[measure]}</th>
          </tr>
        </thead>
        <tbody>
          {measured.map((candidate) => (
            <tr key={candidate.id} data-selected={candidate.id === selected || undefined}>
              <th scope="row">
                <button
                  type="button"
                  aria-pressed={candidate.id === selected}
                  onClick={() => onSelect(candidate.id)}
                >
                  <CandidateName candidate={candidate} />
                </button>
              </th>
              <td className="ak-wide" aria-hidden="true">
                {measure === "relative" ? (
                  <RelativePlot
                    measurement={candidate.measurement}
                    control={control}
                    low={low}
                    high={high}
                  />
                ) : (
                  <span className="ak-plot">
                    <span
                      className="ak-plot-bar"
                      data-original={candidate.strategy === "original" ? "" : undefined}
                      style={{ width: percent((valueOf(candidate) ?? 0) / largest) }}
                    />
                  </span>
                )}
              </td>
              <td className="ak-number">{textOf(candidate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {measure === "relative" ? <p className="ak-note ak-chart-note">{words.noise}</p> : null}
    </section>
  )
}

function Blocks({
  original,
  candidate,
}: {
  readonly original: Measured
  readonly candidate: Measured
}) {
  const { copy, format } = useLab()
  const words = copy.experiment
  // A combination of rules has no short name; the table above shows which one is selected.
  const short = candidate.label.includes(" + ") ? words.candidate : candidate.label
  const data = original.measurement.samples.map((ns, index) => ({
    block: index + 1,
    original: ns,
    candidate: candidate.measurement.samples[index] ?? 0,
  }))
  return (
    <section>
      <h3>{words.blocksTitle}</h3>
      <p>{words.blocksText}</p>
      <p className="ak-legend" aria-hidden="true">
        <span data-original="">{copy.verdicts.original}</span>
        {candidate === original ? null : <span>{short}</span>}
      </p>
      <LineChart
        data={data}
        height={220}
        role="img"
        aria-label={`${words.blocksTitle}: ${copy.verdicts.original}, ${short}`}
      >
        <LineChart.Grid vertical={false} />
        <LineChart.XAxis dataKey="block" tickMargin={8} />
        <LineChart.YAxis
          domain={[0, "auto"]}
          tickFormatter={(ns) => format.time(Number(ns))}
          width={72}
        />
        <LineChart.Line
          dataKey="original"
          dot={false}
          isAnimationActive={false}
          name={copy.verdicts.original}
          stroke="var(--p-subtle)"
          strokeWidth={2}
        />
        {candidate === original ? null : (
          <LineChart.Line
            dataKey="candidate"
            dot={false}
            isAnimationActive={false}
            name={short}
            stroke="var(--ak-accent)"
            strokeWidth={2}
          />
        )}
        <LineChart.Tooltip
          content={
            <LineChart.TooltipContent
              labelFormatter={(block) => `${words.block} ${block}`}
              valueFormatter={(ns) => format.time(Number(ns))}
            />
          }
        />
      </LineChart>
    </section>
  )
}

function Search({ scenario }: { readonly scenario: LabScenario }) {
  const { copy, format } = useLab()
  const words = copy.experiment
  const slowest = Math.max(...scenario.generations.map((g) => g.bestNs ?? 0), 1)
  return (
    <section>
      <h3>{words.search}</h3>
      <table className="ak-table">
        <thead>
          <tr>
            <th scope="col">{words.generation}</th>
            <th scope="col">{words.newCandidates}</th>
            <th scope="col" className="ak-wide" aria-hidden="true" />
            <th scope="col">{words.bestSoFar}</th>
          </tr>
        </thead>
        <tbody>
          {scenario.generations.map(({ candidates, bestNs }, index) => (
            <tr key={index}>
              <th scope="row">{index + 1}</th>
              <td className="ak-number">{candidates}</td>
              <td className="ak-wide" aria-hidden="true">
                <span className="ak-plot">
                  <span
                    className="ak-plot-bar"
                    style={{ width: percent((bestNs ?? 0) / slowest) } satisfies CSSProperties}
                  />
                </span>
              </td>
              <td className="ak-number">
                {bestNs === undefined ? words.notMeasured : format.time(bestNs)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export function ExperimentView({ scenario }: { readonly scenario: LabScenario }) {
  const { copy, format } = useLab()
  const words = copy.experiment
  const isOriginal = (c: LabCandidate) => c.strategy === "original"
  const measured = scenario.candidates
    .filter(isMeasured)
    .sort(
      (a, b) =>
        Number(isOriginal(b)) - Number(isOriginal(a)) ||
        a.measurement.callNs - b.measurement.callNs,
    )
  const original = measured.find(isOriginal)
  const [selected, setSelected] = useState(
    () => scenario.recommendation.candidateId ?? measured.find((c) => c !== original)?.id,
  )
  const chosen = measured.find((c) => c.id === selected) ?? original
  const { kind, reason } = scenario.recommendation
  return (
    <div className="ak-stack">
      <section className="ak-decision" data-kind={kind}>
        <h3>{words.kinds[kind]}</h3>
        <p>{reason}</p>
      </section>
      {original && chosen ? (
        <>
          <Results
            scenario={scenario}
            measured={measured}
            selected={chosen.id}
            onSelect={setSelected}
          />
          <Blocks original={original} candidate={chosen} />
        </>
      ) : (
        <section>
          <p>{words.nothingMeasured}</p>
          <ul className="ak-plain">
            {scenario.candidates.map((candidate) => (
              <li key={candidate.id}>
                <CandidateName candidate={candidate} /> <Verdict candidate={candidate} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {scenario.generations.length > 1 ? <Search scenario={scenario} /> : null}
      <section>
        <h3>{words.log}</h3>
        <Timeline density="compact" size="sm">
          {scenario.progress.map(({ ms, message }, index) => (
            <Timeline.Item key={index} status={message === "Finished" ? "current" : "default"}>
              <Timeline.Rail>
                <Timeline.Marker />
                <Timeline.Connector />
              </Timeline.Rail>
              <Timeline.Content>
                <span className="ak-number">{format.seconds(ms)}</span> {message}
              </Timeline.Content>
            </Timeline.Item>
          ))}
        </Timeline>
      </section>
    </div>
  )
}
