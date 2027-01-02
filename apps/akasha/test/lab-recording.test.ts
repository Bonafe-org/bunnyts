/** The website's lab shows a recording. This runs the same experiments again and compares all but the times. */
import { afterAll, beforeAll, expect, test } from "bun:test"
import { rm } from "node:fs/promises"
import type { LabRecording, RecordedScenario } from "../scripts/lab-recording.ts"
import { createLabProject, LAB_FILE, recordScenario, SCENARIOS } from "../scripts/lab-scenarios.ts"
import { Akasha } from "../src/index.ts"

const recording: LabRecording = await Bun.file(LAB_FILE).json()
const recorded = (id: string): RecordedScenario | undefined =>
  recording.scenarios.find((scenario) => scenario.id === id)
let root: string

beforeAll(async () => {
  root = await createLabProject()
})
afterAll(() => rm(root, { recursive: true, force: true, maxRetries: 10 }))

test("the recording has every scenario and today's rules", () => {
  using akasha = new Akasha(root)
  expect(recording.scenarios.map((s) => s.id)).toEqual(SCENARIOS.map((s) => s.id))
  expect(recording.rules).toEqual(akasha.describeRules())
})

// Which candidates an evolving search reaches depends on what it measured, and native code on
// the compilers here. For those two, only what comes before the first measurement is compared.
const REPEATABLE = new Set(["adult-names", "age-by-name", "shared-tags", "days-to-ms"])

test.each(SCENARIOS.map((scenario) => [scenario.id, scenario] as const))(
  "%s comes out as recorded (re-record with scripts/record-lab.ts)",
  async (id, scenario) => {
    using akasha = new Akasha(root)
    const before = recorded(id)
    const { file } = scenario.options
    const inspection = await akasha.inspect(file)
    expect(before?.source).toBe(await Bun.file(`${root}/${file}`).text())
    expect(before?.opportunities).toEqual(inspection.opportunities)
    expect(before?.tree).toEqual(inspection.trees[inspection.functions[0]!.id]!)
    if (!REPEATABLE.has(id)) return
    const { record } = await recordScenario(akasha, scenario, { benchmark: false })
    expect(before?.record.candidates).toEqual(record.candidates)
    expect(before?.record.validations).toEqual(record.validations)
  },
)
