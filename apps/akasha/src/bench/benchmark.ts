/**
 * Measures implementations in randomized blocks: every block runs each of them once, in a new
 * order. Running one to completion and then the next would count a warming processor or a busy
 * moment as a property of whichever ran then.
 */
import type { BenchmarkRun, CandidateMeasurement, Interval } from "../contracts/index.ts"
import { AkashaError } from "../errors.ts"
import { contentId } from "../hash.ts"
import type { RuntimeSession } from "../runtime/adapter.ts"
import { describeEnvironment } from "./environment.ts"
import {
  bootstrapMedian,
  median,
  medianAbsoluteDeviation,
  seededRandom,
  shuffled,
} from "./statistics.ts"

export interface Subject {
  readonly id: string
  readonly artifactHash: string
  readonly session: RuntimeSession
}

export interface BenchmarkOptions {
  readonly original: Subject
  /** A second session of the original, measured like any other candidate. */
  readonly control: RuntimeSession
  readonly candidates: readonly Subject[]
  readonly inputs: readonly (readonly unknown[])[]
  readonly inputSize: number
  /** True when the function changes its arguments, so every call needs its own. */
  readonly copyEachCall: boolean
  readonly blocks: number
  readonly seed: number
}

const BATCH_NS = 10e6
const WARM_UP_NS = 200e6
const MAX_ITERATIONS = 1_000_000
const MAX_COPIES = 2_000
const CALL_TIMEOUT_MS = 60_000
/** The original may not differ from itself by more than this for a run to count. */
const MAX_CONTROL_SHIFT = 0.05
const MAX_CONTROL_WIDTH = 0.2
/** Processor time is counted in steps of up to 16 ms, so a shorter total says nothing. */
const MIN_CPU_NS = 200e6

/** Runs until the engine has had time to optimize, and returns how many calls fill a batch. */
async function warmUp(session: RuntimeSession, copyEachCall: boolean): Promise<number> {
  const most = copyEachCall ? MAX_COPIES : MAX_ITERATIONS
  let iterations = 1
  let spent = 0
  for (let i = 0; i < 40; i++) {
    const { callNs } = await session.measure({ iterations, timeoutMs: CALL_TIMEOUT_MS })
    spent += callNs * iterations
    const fitting = Math.min(most, Math.max(1, Math.round(BATCH_NS / Math.max(callNs, 0.1))))
    if (spent >= WARM_UP_NS && iterations >= fitting / 2) return fitting
    iterations = Math.min(fitting, iterations * 8)
    if (fitting === 1 && i >= 2) return 1
  }
  return iterations
}

export interface ScreeningScore {
  readonly ns: number
  readonly bytes: number
}

/** A short look at each candidate, to choose which ones a search goes on with. Not evidence. */
export async function screen(
  subjects: readonly Subject[],
  inputs: readonly (readonly unknown[])[],
  copyEachCall: boolean,
  seed: number,
): Promise<Map<string, ScreeningScore>> {
  const iterations = new Map<string, number>()
  const samples = new Map<string, number[]>()
  for (const { id, session } of subjects) {
    await session.prepare(inputs, copyEachCall)
    iterations.set(id, await warmUp(session, copyEachCall))
    samples.set(id, [])
  }
  const random = seededRandom(seed)
  for (let block = 0; block < 5; block++) {
    for (const { id, session } of shuffled(subjects, random)) {
      const request = { iterations: iterations.get(id)!, timeoutMs: CALL_TIMEOUT_MS }
      samples.get(id)!.push((await session.measure(request)).callNs)
    }
  }
  const scores = new Map<string, ScreeningScore>()
  for (const { id, session } of subjects) {
    scores.set(id, { ns: median(samples.get(id)!), bytes: (await session.allocation()) ?? 0 })
  }
  return scores
}

interface Series {
  readonly iterations: number
  readonly call: number[]
  readonly kernel: number[]
  cpuNs: number
  cpuCalls: number
}

const CONTROL = "control"

export async function runBenchmark(options: BenchmarkOptions): Promise<BenchmarkRun> {
  const { original, candidates, inputs, copyEachCall, blocks, seed } = options
  if (blocks < 2) throw new AkashaError("invalid_input", "a benchmark needs at least 2 blocks")
  const startedAt = new Date().toISOString()
  const control: Subject = { ...original, id: CONTROL, session: options.control }
  const subjects = [original, control, ...candidates]

  const series = new Map<string, Series>()
  for (const { id, session } of subjects) {
    await session.prepare(inputs, copyEachCall)
    const iterations = await warmUp(session, copyEachCall)
    series.set(id, { iterations, call: [], kernel: [], cpuNs: 0, cpuCalls: 0 })
  }

  const random = seededRandom(seed)
  const order: string[][] = []
  for (let block = 0; block < blocks; block++) {
    const sequence = shuffled(subjects, random)
    order.push(sequence.map((subject) => subject.id))
    for (const { id, session } of sequence) {
      const own = series.get(id)!
      const result = await session.measure({
        iterations: own.iterations,
        timeoutMs: CALL_TIMEOUT_MS,
      })
      own.call.push(result.callNs)
      if (result.kernelNs !== undefined) own.kernel.push(result.kernelNs)
      if (result.cpuNs !== undefined) {
        own.cpuNs += result.cpuNs * own.iterations
        own.cpuCalls += own.iterations
      }
    }
  }

  const baseline = series.get(original.id)!.call
  /** Ratios inside a block, not differences: a ratio cannot claim more than all of the time. */
  const against = (own: readonly number[]): Interval =>
    bootstrapMedian(
      own.map((value, block) => value / baseline[block]! - 1),
      { seed: seed + 1 },
    )

  const measurements: CandidateMeasurement[] = []
  for (const { id, session, artifactHash } of [original, ...candidates]) {
    const own = series.get(id)!
    const callNs = median(own.call)
    const roundTrips: number[] = []
    for (let i = 0; i < 9; i++) {
      const started = Bun.nanoseconds()
      await session.execute({ args: inputs[i % inputs.length]!, timeoutMs: CALL_TIMEOUT_MS })
      roundTrips.push(Bun.nanoseconds() - started)
    }
    const allocatedBytes = await session.allocation()
    measurements.push({
      candidateId: id,
      callNs,
      callsPerSecond: 1e9 / callNs,
      spreadNs: medianAbsoluteDeviation(own.call),
      ...(own.kernel.length === blocks && { kernelNs: median(own.kernel) }),
      roundTripNs: median(roundTrips),
      coldStartMs: session.coldStartMs,
      ...(own.cpuNs >= MIN_CPU_NS && { cpuNs: own.cpuNs / own.cpuCalls }),
      ...(allocatedBytes !== undefined && { allocatedBytes }),
      samples: own.call,
      ...(id !== original.id && { relative: against(own.call) }),
      runtime: session.runtime,
      artifactHash,
    })
  }

  const controlInterval = against(series.get(CONTROL)!.call)
  return {
    id: contentId(
      "run",
      startedAt,
      seed,
      candidates.map((c) => c.id),
    ),
    startedAt,
    seed,
    blocks,
    inputSize: options.inputSize,
    inputPool: inputs.length,
    environment: describeEnvironment(),
    order,
    measurements,
    control: controlInterval,
    noisy:
      Math.abs(controlInterval.estimate) > MAX_CONTROL_SHIFT ||
      controlInterval.high - controlInterval.low > MAX_CONTROL_WIDTH,
  }
}
