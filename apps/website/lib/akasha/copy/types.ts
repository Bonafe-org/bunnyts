/** Every string of the lab's interface, as one dictionary per language. `{name}` marks a value filled in at render. */
import type { PipelineStep, ScenarioId, View } from "../model"

interface Titled {
  readonly title: string
  readonly text: string
}

export interface LabCopy {
  readonly title: string
  readonly tagline: string
  readonly description: string
  readonly intro: string
  readonly readDocs: string
  /** `{date}` `{cpu}` `{platform}` `{bun}` */
  readonly recorded: string
  /** Says that the engine's own messages are in English. Empty in English. */
  readonly engineLanguage: string
  readonly example: string
  readonly examples: Readonly<Record<ScenarioId, Titled>>
  readonly pipeline: {
    readonly title: string
    readonly hint: string
    readonly steps: Readonly<Record<PipelineStep, Titled>>
    readonly facts: {
      readonly places: string
      readonly space: string
      readonly tried: string
      readonly refuted: string
      readonly survived: string
      readonly inputs: string
      readonly blocks: string
      readonly measured: string
      readonly proposal: string
      readonly yes: string
      readonly no: string
    }
  }
  readonly view: string
  readonly views: Readonly<Record<View, string>>
  readonly verdicts: {
    readonly original: string
    readonly "no-counterexample": string
    readonly refuted: string
    readonly inconclusive: string
  }
  readonly playground: {
    readonly original: string
    readonly candidates: string
    readonly found: string
    readonly nothingFound: string
    readonly requires: string
    readonly limits: string
    /** `{cases}` `{seed}` */
    readonly noDifference: string
    readonly refuted: string
    readonly input: string
    readonly expected: string
    readonly actual: string
    readonly tryTitle: string
    readonly tryText: string
    readonly tryLabel: string
    readonly run: string
    readonly reset: string
    readonly invalid: string
    readonly same: string
    readonly different: string
    readonly notInBrowser: string
  }
  readonly tree: {
    readonly text: string
    readonly label: string
    readonly places: string
  }
  readonly experiment: {
    readonly caption: string
    readonly measure: string
    readonly relative: string
    readonly time: string
    readonly memory: string
    readonly candidate: string
    readonly noise: string
    readonly notMeasured: string
    readonly blocksTitle: string
    readonly blocksText: string
    readonly block: string
    readonly decision: string
    readonly kinds: {
      readonly adopt: string
      readonly "keep-original": string
      readonly "no-decision": string
    }
    readonly search: string
    readonly generation: string
    readonly newCandidates: string
    readonly bestSoFar: string
    readonly log: string
    readonly nothingMeasured: string
  }
  readonly polyglot: {
    readonly text: string
    readonly filter: string
    readonly all: string
    readonly ffi: string
    readonly wasm: string
    readonly process: string
    readonly implementation: string
    readonly perCall: string
    readonly kernel: string
    readonly crossing: string
    readonly unsplit: string
    readonly coldStart: string
    readonly source: string
    readonly note: string
  }
  readonly refactoring: {
    readonly simulated: string
    readonly states: {
      readonly validated: string
      readonly approved: string
      readonly applied: string
      readonly "rolled-back": string
    }
    readonly approve: string
    readonly apply: string
    readonly rollback: string
    readonly restart: string
    readonly edited: string
    readonly change: string
    readonly file: string
    readonly command: string
    readonly conflict: string
    readonly nothing: string
    readonly seeProposal: string
  }
  readonly warren: {
    readonly title: string
    readonly text: string
    readonly illustrative: string
    readonly steps: readonly [Titled, Titled, Titled]
    readonly link: string
  }
}
