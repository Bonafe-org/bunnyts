/** Builds the lab's data from the recording in `recorded.json`. Server only. */
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { transform } from "sucrase"
import type { LabRecording, RecordedScenario } from "../../../akasha/scripts/lab-recording.ts"
import type { AstNode } from "../../../akasha/src/contracts/index.ts"
import { contentDir } from "../content-dir"
import { tokenizeCode } from "../highlight"
import {
  type CodeText,
  type LabCandidate,
  type LabData,
  type LabNode,
  type LabScenario,
  SCENARIO_IDS,
  type ScenarioId,
  type TokenColor,
} from "./model"

const SAMPLE_INPUTS: Readonly<Record<ScenarioId, unknown[]>> = {
  "adult-names": [
    [
      { name: "Ana", age: 31 },
      { name: "Bo", age: 12 },
    ],
  ],
  "age-by-name": [
    [
      { name: "Ana", age: 31 },
      { name: "__proto__", age: 7 },
    ],
  ],
  "shared-tags": [
    ["bun", "http", "http"],
    ["http", "sql"],
  ],
  "order-report": [
    [
      { customer: "Ana", total: 120, paid: true },
      { customer: "Bo", total: -5, paid: false },
    ],
    ["Ana"],
  ],
  "days-to-ms": [7],
  "sum-squares": [[1, 2, 3.5]],
}

/** Collects the colors of every token once, so each token only needs a number. */
class Palette {
  readonly colors: TokenColor[] = []
  readonly #indexes = new Map<string, number>()

  indexOf(color: TokenColor): number {
    const key = `${color.dark} ${color.light}`
    const known = this.#indexes.get(key)
    if (known !== undefined) return known
    this.#indexes.set(key, this.colors.length)
    return this.colors.push(color) - 1
  }
}

const compact = (node: AstNode): LabNode => ({
  kind: node.kind,
  ...(node.label !== undefined && { label: node.label }),
  start: node.range.start,
  end: node.range.end,
  children: node.children.map(compact),
})

/** One function's text as JavaScript that evaluates to the function. */
function toScript(code: string, name: string): string {
  const { code: script } = transform(code, {
    transforms: ["typescript"],
    disableESTransforms: true,
  })
  return `${script.replace(/^\s*export\s+/m, "")}\nreturn ${name}`
}

async function toScenario(
  recorded: RecordedScenario,
  recording: LabRecording,
  tokens: (code: string, lang: string) => Promise<CodeText>,
): Promise<LabScenario> {
  const id = SCENARIO_IDS.find((known) => known === recorded.id)
  if (id === undefined) throw new Error(`the lab has no words for the example ${recorded.id}`)
  const { record, proposal } = recorded
  const { definition } = record
  const run = record.runs.at(-1)
  const front = new Set(record.front)

  const candidates = await Promise.all(
    record.candidates.map(async (candidate): Promise<LabCandidate> => {
      const validation = record.validations.find((v) => v.candidateId === candidate.id)
      const measured = run?.measurements.find((m) => m.candidateId === candidate.id)
      const original = candidate.strategy === "original"
      const inBrowser = candidate.backend === "bun"
      return {
        id: candidate.id,
        label: candidate.label,
        language: candidate.implementationLanguage,
        backend: candidate.backend,
        strategy: candidate.strategy,
        verdict: original ? "no-counterexample" : (validation?.verdict ?? "inconclusive"),
        cases: validation?.cases ?? 0,
        constraints: validation?.constraints ?? [],
        ...(validation?.counterexample && { counterexample: validation.counterexample }),
        ...(validation?.reason !== undefined && { reason: validation.reason }),
        ...(measured && {
          measurement: {
            callNs: measured.callNs,
            coldStartMs: measured.coldStartMs,
            samples: measured.samples.map((ns) => Number(ns.toPrecision(4))),
            ...(measured.kernelNs !== undefined && { kernelNs: measured.kernelNs }),
            ...(measured.allocatedBytes !== undefined && {
              allocatedBytes: measured.allocatedBytes,
            }),
            ...(measured.relative && { relative: measured.relative }),
          },
        }),
        onFront: front.has(candidate.id),
        code: await tokens(candidate.code, candidate.implementationLanguage),
        ...(inBrowser && { script: toScript(candidate.code, definition.functionName) }),
      }
    }),
  )

  let bestNs: number | undefined
  const generations = record.generations.map(({ candidateIds, screening }) => {
    for (const { ns } of Object.values(screening)) bestNs = Math.min(bestNs ?? ns, ns)
    return { candidates: candidateIds.length, ...(bestNs !== undefined && { bestNs }) }
  })

  return {
    id,
    file: definition.file,
    functionName: definition.functionName,
    source: await tokens(recorded.source, recorded.function.file.endsWith(".js") ? "js" : "ts"),
    opportunities: recorded.opportunities.map(({ ruleId, summary, range }) => {
      const rule = recording.rules.find((r) => r.id === ruleId)
      return {
        ruleId,
        summary,
        range,
        description: rule?.description ?? "",
        preconditions: rule?.preconditions ?? [],
      }
    }),
    tree: compact(recorded.tree),
    searchSpace: record.searchSpace,
    strategy: record.strategyUsed,
    stoppedBecause: record.stoppedBecause,
    seed: definition.seed,
    cases: definition.cases,
    blocks: definition.blocks,
    inputSize: definition.inputSize,
    candidates,
    generations,
    ...(run && { control: run.control }),
    noisy: run?.noisy ?? false,
    recommendation: record.recommendation,
    progress: recorded.progress,
    ...(proposal && {
      proposal: {
        id: proposal.id,
        diff: proposal.diff,
        reason: proposal.reason,
        after: await tokens(applyDiff(recorded.source, proposal.diff), "ts"),
      },
    }),
    sampleInput: JSON.stringify(SAMPLE_INPUTS[id]),
  }
}

/** The file after a unified diff. The recording is ours, so a hunk that does not fit is a bug. */
export function applyDiff(before: string, diff: string): string {
  const source = before.split("\n")
  const result: string[] = []
  let position = 0
  for (const line of diff.split("\n")) {
    const hunk = /^@@ -(\d+)/.exec(line)
    if (hunk) {
      const start = Number(hunk[1]) - 1
      result.push(...source.slice(position, start))
      position = start
    } else if (/^(---|\+\+\+) /.test(line)) {
      continue
    } else if (line.startsWith("+")) {
      result.push(line.slice(1))
    } else if (line.startsWith("-") || line.startsWith(" ")) {
      if (source[position] !== line.slice(1)) throw new Error("the recorded diff does not fit")
      if (line.startsWith(" ")) result.push(line.slice(1))
      position += 1
    }
  }
  return [...result, ...source.slice(position)].join("\n")
}

export async function readRecording(): Promise<LabRecording> {
  const file = join(contentDir("docs"), "../../lib/akasha/recorded.json")
  return JSON.parse(await readFile(file, "utf8"))
}

export async function getLabData(): Promise<LabData> {
  const recording = await readRecording()
  const palette = new Palette()
  const tokens = async (code: string, lang: string): Promise<CodeText> =>
    (await tokenizeCode(code, lang)).map((line) =>
      line.map(({ text, dark, light }) => [text, palette.indexOf({ dark, light })] as const),
    )
  const scenarios = await Promise.all(
    recording.scenarios.map((scenario) => toScenario(scenario, recording, tokens)),
  )
  const environment = recording.scenarios[0]?.record.runs[0]?.environment
  if (environment === undefined) throw new Error("the lab's recording has no measurements")
  return {
    recordedAt: recording.recordedAt,
    environment,
    compilers: recording.compilers,
    palette: palette.colors,
    scenarios: SCENARIO_IDS.flatMap((id) => scenarios.filter((s) => s.id === id)),
  }
}
