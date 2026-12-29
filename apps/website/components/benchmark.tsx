"use client"

// The performance chapter: one measured result per scroll step, as a headline, with the suites listed underneath.

import Link from "next/link"
import { useRef } from "react"
import data from "@/lib/benchmark-data.json"
import { Chapter } from "./landing/chapter"
import { useScrollSteps } from "./landing/use-scroll-steps"

type Suite = "plaintext" | "json" | "realWorld" | "memory" | "bundle"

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
  readonly id: Suite
  readonly label: string
  /** What the number counts, read after it: "353,412 requests per second serving plain text". */
  readonly measure: string
  readonly decimals: number
  readonly direction: "higher" | "lower"
  readonly valueOf: (entry: Entry) => number | null
}

const SUITES: readonly SuiteMeta[] = [
  {
    id: "plaintext",
    label: "Plain text",
    measure: "requests per second serving plain text",
    decimals: 0,
    direction: "higher",
    valueOf: (e) => e.plaintextRps,
  },
  {
    id: "json",
    label: "JSON",
    measure: "requests per second serving JSON",
    decimals: 0,
    direction: "higher",
    valueOf: (e) => e.jsonRps,
  },
  {
    id: "realWorld",
    label: "Params + POST",
    measure: "requests per second with params and a JSON POST",
    decimals: 0,
    direction: "higher",
    valueOf: (e) => e.realWorldRps,
  },
  {
    id: "memory",
    label: "Memory",
    measure: "MB of memory",
    decimals: 1,
    direction: "lower",
    valueOf: (e) => e.memoryMb,
  },
  {
    id: "bundle",
    label: "Bundle size",
    measure: "KB bundle",
    decimals: 1,
    direction: "lower",
    valueOf: (e) => e.bundleKb,
  },
]

const RESULTS: readonly Entry[] = data.results
const BUNNY_ID = "bunny-aot"

function formatNumber(n: number, decimals: number): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

function ordinal(n: number): string {
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`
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

function BenchmarkStage() {
  const rootRef = useRef<HTMLDivElement>(null)
  const [step, select] = useScrollSteps(rootRef, SUITES.length)
  const suite = SUITES[step] ?? SUITES[0]!
  const result = STANDINGS[step]

  return (
    <div ref={rootRef} className="landing-recognition">
      <div className="landing-recognition-titles">
        <span data-fade="" className="landing-st4">
          Performance
        </span>
        <h2 key={suite.id} className="landing-st2 landing-recognition-title">
          <span className="landing-line">
            <span>
              {result
                ? `${formatNumber(result.value, suite.decimals)} ${suite.measure}`
                : suite.label}
            </span>
          </span>
          {result ? (
            <span className="landing-line">
              <span>
                {ordinal(result.rank)} of {result.measured} frameworks measured
              </span>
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
            <span className="landing-recognition-label">{item.label}</span>
          </button>
        ))}
      </div>

      <p data-fade="" className="landing-footnote">
        {data.cpuModel} · Bun {data.bunVersion} · Node {data.nodeVersion} · {data.serverWorkers}{" "}
        worker · {data.connections} conns · BunnyTS runs in minimal mode (security headers off).{" "}
        <Link href="/docs/benchmarks" className="underline underline-offset-4">
          Method and full table
        </Link>
      </p>
    </div>
  )
}

export function Benchmark() {
  return (
    <Chapter
      id="benchmarks"
      scene="performance"
      circles={3}
      screens={SUITES.length + 1}
      label="Performance"
    >
      <BenchmarkStage />
    </Chapter>
  )
}
