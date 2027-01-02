/** The experiments in the website's lab, and what is kept of each. Shared with the test that repeats them. */
import { cp, mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Akasha, ExperimentOptions } from "../src/index.ts"
import type { RecordedScenario } from "./lab-recording.ts"

export const LAB_FILE = join(import.meta.dir, "../../website/lib/akasha/recorded.json")

export interface Scenario {
  readonly id: string
  readonly options: Omit<ExperimentOptions, "root">
}

const lab = (name: string): string => `examples/lab/${name}.ts`

export const SCENARIOS: readonly Scenario[] = [
  { id: "adult-names", options: { file: lab("adult-names") } },
  {
    id: "age-by-name",
    options: {
      file: lab("age-by-name"),
      hypotheses: [lab("age-by-name.assign")],
      inputSize: 200,
    },
  },
  { id: "shared-tags", options: { file: lab("shared-tags") } },
  { id: "days-to-ms", options: { file: lab("days-to-ms") } },
  {
    id: "order-report",
    options: { file: lab("order-report"), strategy: "evolve", maxCandidates: 40 },
  },
  {
    id: "sum-squares",
    options: {
      file: "examples/polyglot/sum.ts",
      experimentFile: "examples/polyglot/sum.akasha.ts",
    },
  },
]

/** The examples in a directory of their own, set up as a project on current Bun would be. */
export async function createLabProject(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "akasha-lab-"))
  await cp(join(import.meta.dir, "..", "examples"), join(root, "examples"), { recursive: true })
  const compilerOptions = { strict: true, target: "ESNext", module: "Preserve", noEmit: true }
  await Bun.write(join(root, "tsconfig.json"), JSON.stringify({ compilerOptions }))
  return root
}

export async function recordScenario(
  akasha: Akasha,
  { id, options }: Scenario,
  overrides: Partial<ExperimentOptions> = {},
): Promise<RecordedScenario> {
  const inspection = await akasha.inspect(options.file)
  const [target] = inspection.functions
  const tree = target && inspection.trees[target.id]
  if (target === undefined || tree === undefined) throw new Error(`${options.file} has no function`)
  const started = performance.now()
  const progress: { ms: number; message: string }[] = []
  const record = await akasha.experiment({
    ...options,
    ...overrides,
    onProgress: ({ message }) =>
      progress.push({ ms: Math.round(performance.now() - started), message }),
  })
  progress.push({ ms: Math.round(performance.now() - started), message: "Finished" })
  const { kind, candidateId } = record.recommendation
  const proposable =
    kind === "adopt" &&
    record.candidates.find((c) => c.id === candidateId)?.implementationLanguage === "typescript"
  return {
    id,
    source: await Bun.file(join(akasha.root, options.file)).text(),
    function: target,
    opportunities: inspection.opportunities,
    tree,
    record,
    progress,
    ...(proposable && { proposal: akasha.propose(record.id) }),
  }
}
