"use client"

// The performance chapter: one measured result per scroll step, as a headline, with the suites listed underneath.

import Link from "next/link"
import { useRef } from "react"
import data from "@/lib/benchmark-data.json"
import { fill } from "@/lib/landing-copy/format"
import type { PerformanceCopy, SuiteId } from "@/lib/landing-copy/types"
import { Chapter } from "./landing/chapter"
import { useScrollSteps } from "./landing/use-scroll-steps"
import { localizedPath } from "@/lib/i18n/paths"
import type { LocaleCode } from "@/lib/locales"

interface Entry {
  readonly id: string
  readonly name: string
  readonly runtime: string
  readonly plaintextRps: number
  readonly jsonRps: number
  readonly paramsQueryRps: number
  readonly jsonPostRps: number
  readonly realWorldRps: number
  readonly memoryMb: number
  readonly bundleKb: number | null
}

interface SuiteMeta {
  readonly id: SuiteId
  readonly decimals: number
  readonly direction: "higher" | "lower"
  readonly valueOf: (entry: Entry) => number | null
}

const SUITES: readonly SuiteMeta[] = [
  {
    id: "plaintext",
    decimals: 0,
    direction: "higher",
    valueOf: (e) => e.plaintextRps,
  },
  {
    id: "json",
    decimals: 0,
    direction: "higher",
    valueOf: (e) => e.jsonRps,
  },
  {
    id: "realWorld",
    decimals: 0,
    direction: "higher",
    valueOf: (e) => e.realWorldRps,
  },
  {
    id: "memory",
    decimals: 1,
    direction: "lower",
    valueOf: (e) => e.memoryMb,
  },
  {
    id: "bundle",
    decimals: 1,
    direction: "lower",
    valueOf: (e) => e.bundleKb,
  },
]

const RESULTS: readonly Entry[] = data.results
const BUNNY_ID = "bunny-aot"

function formatNumber(n: number, decimals: number, localeTag: string): string {
  return n.toLocaleString(localeTag, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

/** "1st of 12 frameworks measured", in the page's language. */
function standingLine(copy: PerformanceCopy, localeTag: string, rank: number, count: number) {
  const category = new Intl.PluralRules(localeTag, { type: "ordinal" }).select(rank)
  const suffix = copy.ordinalSuffix[category] ?? copy.ordinalSuffix.other ?? ""
  return fill(copy.standing, { rank, suffix, count })
}

/** BunnyTS's own figure for a suite and where it places among everything measured, straight from the data. */
function standing(suite: SuiteMeta) {
  const values = RESULTS.flatMap((entry) => {
    const value = suite.valueOf(entry)
    return value === null ? [] : [{ id: entry.id, value }]
  })
  const bunny = values.find((item) => item.id === BUNNY_ID)
  if (!bunny) return undefined
  const ahead = values.filter((item) =>
    suite.direction === "higher" ? item.value > bunny.value : item.value < bunny.value,
  ).length
  return { value: bunny.value, rank: ahead + 1, measured: values.length }
}

const STANDINGS = SUITES.map(standing)

interface BenchmarkProps {
  readonly copy: PerformanceCopy
  /** The BCP 47 tag numbers are formatted in. */
  readonly localeTag: string
  readonly locale: LocaleCode
}

function BenchmarkStage({ copy, localeTag, locale }: BenchmarkProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [step, select] = useScrollSteps(rootRef, SUITES.length)
  const suite = SUITES[step] ?? SUITES[0]!
  const result = STANDINGS[step]
  const suiteCopy = copy.suites[suite.id]

  return (
    <div ref={rootRef} className="landing-recognition">
      <div className="landing-recognition-titles">
        <span data-fade="" className="landing-st4">
          {copy.eyebrow}
        </span>
        <h2 key={suite.id} className="landing-st2 landing-recognition-title">
          <span className="landing-line">
            <span>
              {result
                ? fill(suiteCopy.measure, {
                    value: formatNumber(result.value, suite.decimals, localeTag),
                  })
                : suiteCopy.label}
            </span>
          </span>
          {result ? (
            <span className="landing-line">
              <span>{standingLine(copy, localeTag, result.rank, result.measured)}</span>
            </span>
          ) : null}
        </h2>
      </div>

      <div data-fade="" className="landing-recognition-nav">
        {SUITES.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className="landing-recognition-item"
            data-active={index === step ? "" : undefined}
            aria-current={index === step ? "step" : undefined}
            onClick={() => select(index)}
          >
            <span className="landing-recognition-num">{String(index + 1).padStart(2, "0")}</span>
            <span className="landing-recognition-progress">
              <span className="landing-recognition-bar" />
            </span>
            <span className="landing-recognition-label">{copy.suites[item.id].label}</span>
          </button>
        ))}
      </div>

      <p data-fade="" className="landing-footnote">
        {fill(copy.footnote, {
          cpu: data.cpuModel,
          bun: data.bunVersion,
          node: data.nodeVersion,
          workers: data.serverWorkers,
          connections: data.connections,
        })}{" "}
        <Link
          href={localizedPath(locale, "/docs/benchmarks")}
          className="underline underline-offset-4"
        >
          {copy.method}
        </Link>
      </p>
    </div>
  )
}

export function Benchmark({ copy, localeTag, locale }: BenchmarkProps) {
  return (
    <Chapter id="benchmarks" scene="performance" screens={SUITES.length + 1} label={copy.eyebrow}>
      <BenchmarkStage copy={copy} localeTag={localeTag} locale={locale} />
    </Chapter>
  )
}
