/** Akasha as an object: everything the command line does, for any program that wants to call it. */
import { realpathSync } from "node:fs"
import { analyze } from "./analysis/analyze.ts"
import { findFunctions } from "./analysis/functions.ts"
import { resolveInside } from "./analysis/paths.ts"
import { Project } from "./analysis/project.ts"
import { toTree } from "./analysis/tree.ts"
import { describeEnvironment } from "./bench/environment.ts"
import type {
  Analysis,
  AstNode,
  ExperimentRecord,
  FileAnalysis,
  Proposal,
  RuleInfo,
} from "./contracts/index.ts"
import { AkashaError } from "./errors.ts"
import { type Evidence, KnowledgeStore } from "./knowledge/store.ts"
import {
  DEFAULTS,
  type ExperimentOptions,
  repeatBenchmark,
  runExperiment,
} from "./lab/experiment.ts"
import * as refactor from "./refactor/refactor.ts"
import { RuleRegistry } from "./rules/registry.ts"
import { RuntimeRegistry } from "./runtime/registry.ts"

export interface Inspection extends FileAnalysis {
  /** The syntax tree of each function, by its id. */
  readonly trees: Readonly<Record<string, AstNode>>
  /** What earlier experiments found for functions of the same shape, by function id. */
  readonly evidence: Readonly<Record<string, readonly Evidence[]>>
}

export class Akasha implements Disposable {
  readonly root: string
  readonly rules: RuleRegistry
  readonly runtimes: RuntimeRegistry
  readonly #store: KnowledgeStore

  /** Nothing outside of `root` is read as a source or written. */
  constructor(
    root: string,
    tools: { readonly rules?: RuleRegistry; readonly runtimes?: RuntimeRegistry } = {},
  ) {
    try {
      this.root = realpathSync(root)
    } catch {
      throw new AkashaError("not_found", `${root} does not exist`)
    }
    this.rules = tools.rules ?? new RuleRegistry()
    this.runtimes = tools.runtimes ?? new RuntimeRegistry()
    this.#store = new KnowledgeStore(KnowledgeStore.directoryOf(this.root))
  }

  describeRules(): RuleInfo[] {
    return this.rules.describe()
  }

  /** Reads a file or a directory. No code of the project runs. */
  async analyze(path: string): Promise<Analysis> {
    const analysis = await analyze(this.root, path, this.rules)
    this.#store.saveAnalysis(analysis)
    return analysis
  }

  async inspect(path: string): Promise<Inspection> {
    const { files, skipped } = await this.analyze(path)
    const [file] = files
    if (file === undefined || files.length > 1) {
      const reason = skipped[0]?.reason ?? "inspect takes one file"
      throw new AkashaError("invalid_input", reason)
    }
    const absolute = await resolveInside(this.root, path)
    const source = new Project([absolute]).source(absolute)
    const here = { ...describeEnvironment(), inputSize: DEFAULTS.inputSize }
    return {
      ...file,
      trees: Object.fromEntries(
        findFunctions(source).map((f) => [`${file.file}#${f.name}`, toTree(source, f.declaration)]),
      ),
      evidence: Object.fromEntries(
        file.functions.map((f) => [f.id, this.#store.evidence(f.shapeHash, here)]),
      ),
    }
  }

  /** Runs the project's own code, in child processes and with the rights of this one. */
  experiment(options: Omit<ExperimentOptions, "root">): Promise<ExperimentRecord> {
    return runExperiment({ ...options, root: this.root }, this.#tools())
  }

  benchmark(
    id: string,
    options: { readonly blocks?: number; readonly inputSize?: number } = {},
  ): Promise<ExperimentRecord> {
    return repeatBenchmark(this.root, id, options, this.#tools())
  }

  report(id: string): ExperimentRecord {
    return this.#store.experiment(id)
  }

  propose(experimentId: string, candidateId?: string): Proposal {
    return refactor.propose(this.#store, experimentId, candidateId)
  }

  proposal(id: string): Proposal {
    return this.#store.proposal(id).proposal
  }

  approve(id: string): Proposal {
    return refactor.approve(this.#store, id)
  }

  apply(id: string, options?: refactor.ApplyOptions): Promise<refactor.ApplyResult> {
    return refactor.apply(this.root, this.#store, id, options)
  }

  rollback(id: string): Promise<Proposal> {
    return refactor.rollback(this.root, this.#store, id)
  }

  /** How many records the store holds, by table. */
  counts(): Readonly<Record<string, number>> {
    return this.#store.counts()
  }

  #tools() {
    return { rules: this.rules, runtimes: this.runtimes, store: this.#store }
  }

  [Symbol.dispose](): void {
    this.#store[Symbol.dispose]()
  }
}
