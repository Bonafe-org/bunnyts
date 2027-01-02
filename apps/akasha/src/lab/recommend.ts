/** Turns a benchmark into advice, and says when it does not support any. */
import type {
  BenchmarkRun,
  Candidate,
  CandidateMeasurement,
  Recommendation,
} from "../contracts/index.ts"
import { paretoFront } from "./pareto.ts"

/** A smaller gain than this is not worth changing code for. */
const MIN_GAIN = 0.05
/** Candidates this close to the fastest count as equally fast, and the smallest change wins. */
const EQUALLY_FAST = 1.05

const percent = (value: number): string => {
  const share = Math.abs(value * 100)
  return `${share.toFixed(share > 95 && share < 100 ? 1 : 0)}%`
}

export function frontOf(run: BenchmarkRun): string[] {
  const points = run.measurements.map((m) => ({
    id: m.candidateId,
    ns: m.callNs,
    // Memory that cannot be seen is no advantage.
    bytes: m.allocatedBytes ?? Number.POSITIVE_INFINITY,
  }))
  return paretoFront(points).map((point) => point.id)
}

export function recommend(
  run: BenchmarkRun | undefined,
  candidates: readonly Candidate[],
): Recommendation {
  if (run === undefined) return { kind: "no-decision", reason: "Nothing was measured." }
  if (run.noisy) {
    return {
      kind: "no-decision",
      reason: "The original differed too much from itself. Close other programs and measure again.",
    }
  }
  const candidateOf = (m: CandidateMeasurement): Candidate | undefined =>
    candidates.find((c) => c.id === m.candidateId)
  const noise = Math.max(Math.abs(run.control.low), Math.abs(run.control.high))
  const faster = run.measurements
    .filter((m) => {
      const { relative } = m
      return relative !== undefined && relative.high < -noise && relative.estimate <= -MIN_GAIN
    })
    .sort((a, b) => a.callNs - b.callNs)
  const sameRuntime = faster.filter((m) => candidateOf(m)?.backend === "bun")
  const [fastest] = sameRuntime
  // Another language is only worth a mention when its interval lies clear of the best rewrite's.
  const foreign = faster.find(
    (m) =>
      candidateOf(m)?.backend !== "bun" &&
      (fastest === undefined || m.relative!.high < fastest.relative!.low),
  )
  const note =
    foreign === undefined
      ? ""
      : ` ${candidateOf(foreign)?.label} is faster${fastest === undefined ? "" : " still"}, by ${percent(foreign.relative!.estimate)}, and would be a change of architecture.`
  if (fastest === undefined) {
    return {
      kind: "keep-original",
      reason: `No rewrite was faster by at least ${percent(MIN_GAIN)} beyond the noise.${note}`,
    }
  }
  const size = (m: CandidateMeasurement): number => candidateOf(m)?.history.length ?? 0
  const chosen = sameRuntime
    .filter((m) => m.callNs <= fastest.callNs * EQUALLY_FAST)
    .sort((a, b) => size(a) - size(b) || a.callNs - b.callNs)[0]!
  const original = run.measurements.find((m) => m.relative === undefined)
  const [before, after] = [original?.allocatedBytes, chosen.allocatedBytes]
  const memory =
    before === undefined || after === undefined || Math.abs(after - before) <= before * 0.1
      ? "about the same memory"
      : `${after < before ? "less" : "more"} memory (${after} bytes a call, was ${before})`
  const { estimate, low, high } = chosen.relative!
  return {
    kind: "adopt",
    candidateId: chosen.candidateId,
    reason: `${percent(estimate)} less time (95% interval ${percent(high)} to ${percent(low)}) and ${memory}, for inputs of size ${run.inputSize} on this machine.${note}`,
  }
}
