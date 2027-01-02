/** Records the experiments the website's lab shows: `bun scripts/record-lab.ts`. Takes minutes. */
import { rm } from "node:fs/promises"
import { Akasha } from "../src/index.ts"
import type { Compiler } from "../src/runtime/toolchains.ts"
import type { LabRecording } from "./lab-recording.ts"
import { createLabProject, LAB_FILE, recordScenario, SCENARIOS } from "./lab-scenarios.ts"

const root = await createLabProject()
try {
  using akasha = new Akasha(root)
  const scenarios = []
  // One at a time: two experiments at once would measure each other.
  for (const scenario of SCENARIOS) {
    console.log(`${scenario.id}…`)
    scenarios.push(await recordScenario(akasha, scenario))
  }
  const { compilers } = await akasha.runtimes.status()
  const version = (name: Compiler) => {
    const status = compilers[name]
    return status.available ? status.version : ""
  }
  const recording: LabRecording = {
    recordedAt: new Date().toISOString().slice(0, 10),
    rules: akasha.describeRules(),
    compilers: {
      rustc: version("rustc"),
      clang: version("clang"),
      blood: version("blood"),
    },
    scenarios,
  }
  await Bun.write(LAB_FILE, `${JSON.stringify(recording, null, 1)}\n`)
  console.log(`${LAB_FILE}: ${(Bun.file(LAB_FILE).size / 1024).toFixed(0)} KiB`)
} finally {
  await rm(root, { recursive: true, force: true, maxRetries: 10 })
}
