/** Runs an experiment: generate candidates, refute what can be refuted, measure the rest, decide. */
import { join } from "node:path"
import { shapeHash, findFunctions } from "../analysis/functions.ts"
import { languageOf } from "../analysis/analyze.ts"
import { resolveInside, toProjectPath } from "../analysis/paths.ts"
import { Project } from "../analysis/project.ts"
import { runBenchmark, screen, type Subject } from "../bench/benchmark.ts"
import {
  type BenchmarkRun,
  type Candidate,
  type ExperimentDefinition,
  type ExperimentRecord,
  type ExperimentStatus,
  type GenerationRecord,
  SCHEMA_VERSION,
  type SearchStrategy,
  type Validation,
} from "../contracts/index.ts"
import { AkashaError } from "../errors.ts"
import { contentId, sha256 } from "../hash.ts"
import { KnowledgeStore } from "../knowledge/store.ts"
import type { RuleRegistry } from "../rules/registry.ts"
import type { Artifact, RuntimeSession } from "../runtime/adapter.ts"
import type { RuntimeRegistry } from "../runtime/registry.ts"
import { firstDifference } from "../validation/compare.ts"
import { generateInputs, type Purpose } from "../validation/generate.ts"
import { type Shape, shapesOfInterface, shapesOfParameters } from "../validation/shape.ts"
import { isRepeatable, validate } from "../validation/validate.ts"
import { type Rendered, VariantSpace } from "../variants/space.ts"
import { ExperimentFile, type ForeignCandidate } from "./experiment-file.ts"
import { frontOf, recommend } from "./recommend.ts"
import { type Genome, genomeKey, type Score, search, spaceSize } from "./search.ts"

export interface ExperimentOptions {
  /** Absolute path of the project. Every file must be below it. */
  readonly root: string
  readonly file: string
  readonly functionName?: string
  readonly seed?: number
  readonly strategy?: SearchStrategy | "auto"
  readonly maxCandidates?: number
  readonly timeBudgetMs?: number
  /** Inputs each candidate is compared on. */
  readonly cases?: number
  readonly blocks?: number
  /** Length of the arrays to measure with. */
  readonly inputSize?: number
  readonly benchmark?: boolean
  /** Files that each hold another way to write the function, from whoever wrote it. */
  readonly hypotheses?: readonly string[]
  /** An `*.akasha.ts` file with inputs, or with implementations in other languages. */
  readonly experimentFile?: string
  readonly onProgress?: (progress: ExperimentProgress) => void
  readonly signal?: AbortSignal
}

export interface ExperimentProgress {
  readonly status: ExperimentStatus
  readonly message: string
}

export interface ExperimentTools {
  readonly rules: RuleRegistry
  readonly runtimes: RuntimeRegistry
  readonly store: KnowledgeStore
}

export const DEFAULTS = {
  seed: 1,
  strategy: "auto",
  maxCandidates: 32,
  timeBudgetMs: 120_000,
  cases: 200,
  blocks: 24,
  inputSize: 1000,
  benchmark: true,
} as const

const TEST_INPUT_SIZE = 12
const INPUT_POOL = 8
const CALL_TIMEOUT_MS = 5_000
/** Rewrites that reach the full benchmark. Implementations in other languages always do. */
const MAX_FINALISTS = 6
const JSON_ONLY = "Values that JSON cannot carry (NaN, infinities, -0, undefined) were left out."
const NEW_VALUES =
  "Only the result is compared: another runtime cannot share or change the caller's objects."

const survivesJson = (value: unknown): boolean => {
  const text = JSON.stringify(value)
  return text !== undefined && firstDifference(JSON.parse(text), value) === undefined
}

/** Everything that was prepared for one function, shared by a first run and a repeated benchmark. */
class Bench implements AsyncDisposable {
  readonly file: string
  readonly original: Artifact
  readonly #runtimes: RuntimeRegistry
  readonly #sessions = new Set<RuntimeSession>()

  constructor(runtimes: RuntimeRegistry, file: string, original: Artifact) {
    this.#runtimes = runtimes
    this.file = file
    this.original = original
  }

  async open(artifact: Artifact): Promise<RuntimeSession> {
    const backend =
      artifact.kind === "module"
        ? "bun"
        : artifact.kind === "program"
          ? "process"
          : artifact.backend
    const adapter = this.#runtimes.for({ language: artifact.language, backend })
    const session = await adapter.open(artifact)
    this.#sessions.add(session)
    return session
  }

  async close(session: RuntimeSession): Promise<void> {
    this.#sessions.delete(session)
    await session[Symbol.asyncDispose]()
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await Promise.all([...this.#sessions].map((session) => this.close(session)))
  }
}

interface Inputs {
  make(purpose: Purpose, count: number, size: number): Promise<unknown[][]>
  readonly constraints: readonly string[]
}

function inputsFrom(
  extras: ExperimentFile | undefined,
  project: Project,
  file: string,
  name: string,
  seed: number,
): Inputs {
  const constraints = [...(extras?.constraints ?? [])]
  // Measuring draws from another seed, so that it is not done on the very inputs tested with.
  const seedFor = (purpose: Purpose): number => (purpose === "test" ? seed : seed + 1)
  if (extras?.makesInputs) {
    return {
      constraints: [...constraints, "Inputs come from the experiment file."],
      make: (purpose, count, size) => extras.generate(seedFor(purpose), size, count),
    }
  }
  const fn = findFunctions(project.source(file)).find((f) => f.name === name)!
  const shapes = shapesOfParameters(project.checker, fn.node)
  if (!shapes.ok) {
    throw new AkashaError(
      "unsupported",
      `inputs for ${name} cannot be made from its types (${shapes.reason}). Write them in an experiment file and pass it with --with`,
    )
  }
  return {
    constraints: [
      ...constraints,
      "Inputs are generated from the parameter types, without holes in arrays.",
    ],
    make: async (purpose, count, size) =>
      generateInputs(shapes.shapes, { seed: seedFor(purpose), count, size, purpose }),
  }
}

/** The function to work on: the named one, or the only one that an experiment could be about. */
function chooseFunction(
  project: Project,
  file: string,
  wanted: string | undefined,
  rules: RuleRegistry,
): string {
  if (wanted !== undefined) return wanted
  const source = project.source(file)
  const possible = findFunctions(source).filter((f) => f.notTargetable === undefined)
  const withRewrites = possible.filter((f) =>
    rules
      .list()
      .some(
        (r) =>
          r.find({ source, checker: project.checker, fn: f.node, declared: new Map() }).length > 0,
      ),
  )
  const [only, ...others] = possible.length === 1 ? possible : withRewrites
  if (only !== undefined && others.length === 0) return only.name
  const names = (withRewrites.length > 0 ? withRewrites : possible).map((f) => f.name)
  throw new AkashaError(
    "invalid_input",
    names.length === 0
      ? "this file has no function to experiment with"
      : `choose a function with --function: ${names.join(", ")}`,
  )
}

export async function runExperiment(
  options: ExperimentOptions,
  { rules, runtimes, store }: ExperimentTools,
): Promise<ExperimentRecord> {
  const { root, signal } = options
  const report = (status: ExperimentStatus, message: string): void => {
    signal?.throwIfAborted()
    options.onProgress?.({ status, message })
  }
  const deadline = Date.now() + (options.timeBudgetMs ?? DEFAULTS.timeBudgetMs)
  const outOfTime = (): boolean => Date.now() > deadline

  await using cleanup = new AsyncDisposableStack()
  const extras =
    options.experimentFile === undefined
      ? undefined
      : cleanup.use(await ExperimentFile.open(root, options.experimentFile))
  const file = await resolveInside(root, options.file)
  if (extras !== undefined && extras.targetFile !== file) {
    throw new AkashaError("invalid_input", "the experiment file is about another source file")
  }
  const project = new Project([file])
  const [syntaxError] = project.syntaxErrors(file)
  if (syntaxError !== undefined) throw new AkashaError("invalid_input", syntaxError)
  const name = chooseFunction(project, file, options.functionName ?? extras?.functionName, rules)
  const source = project.source(file)
  const space = new VariantSpace(project, file, name, rules)
  const shape = shapeHash(source, findFunctions(source).find((f) => f.name === name)!.declaration)
  const sourceLanguage = languageOf(source)
  const sourceHash = sha256(source.text)

  const hypotheses = await Promise.all(
    (options.hypotheses ?? []).map(async (path) => {
      const text = await Bun.file(await resolveInside(root, path)).text()
      const label = toProjectPath(root, await resolveInside(root, path))
      return { label, text, rendered: space.renderHypothesis(text, label) }
    }),
  )
  const benchmark = options.benchmark ?? DEFAULTS.benchmark
  const extrasHash =
    extras === undefined && hypotheses.length === 0
      ? undefined
      : sha256(JSON.stringify([await extras?.hash(), hypotheses.map((h) => h.text)]))
  const definition: ExperimentDefinition = {
    file: toProjectPath(root, file),
    functionName: name,
    sourceHash,
    seed: options.seed ?? DEFAULTS.seed,
    strategy: options.strategy ?? DEFAULTS.strategy,
    maxCandidates: options.maxCandidates ?? DEFAULTS.maxCandidates,
    timeBudgetMs: options.timeBudgetMs ?? DEFAULTS.timeBudgetMs,
    cases: options.cases ?? DEFAULTS.cases,
    blocks: options.blocks ?? DEFAULTS.blocks,
    inputSize: options.inputSize ?? DEFAULTS.inputSize,
    benchmark,
    ...(options.experimentFile !== undefined && { experimentFile: options.experimentFile }),
    ...(extrasHash !== undefined && { extrasHash }),
  }
  const id = contentId("exp", definition)
  const { seed } = definition
  report("generating", `places the rules can rewrite in ${name}: ${space.places.length}`)

  const moduleArtifact = (text: string): Artifact => ({
    kind: "module",
    language: sourceLanguage,
    hash: sha256(text),
    file,
    text,
    functionName: name,
  })
  const bench = cleanup.use(new Bench(runtimes, file, moduleArtifact(source.text)))
  const inputs = inputsFrom(extras, project, file, name, seed)
  const testInputs = await inputs.make("test", definition.cases, TEST_INPUT_SIZE)
  const benchInputs = await inputs.make("measure", INPUT_POOL, definition.inputSize)
  const originalSession = await bench.open(bench.original)
  if (!(await isRepeatable(originalSession, testInputs, CALL_TIMEOUT_MS))) {
    throw new AkashaError(
      "unsupported",
      `${name} gives different results for the same input, so nothing can be compared with it`,
    )
  }

  // --- Candidates ---------------------------------------------------------------------------
  const originalId = contentId("cand", sourceLanguage, space.original.text)
  const common = { originalId, sourceHash, sourceLanguage } as const
  const original: Candidate = {
    ...common,
    id: originalId,
    label: "original",
    implementationLanguage: sourceLanguage,
    backend: "bun",
    strategy: "original",
    generation: 0,
    parents: [],
    history: [],
    code: space.original.code,
  }
  const candidates = new Map<string, Candidate>([[originalId, original]])
  const validations = new Map<string, Validation>()
  const artifacts = new Map<string, Artifact>([[originalId, bench.original]])
  store.saveImplementation(originalId, space.original.text, bench.original)

  const ruleConstraints = (rendered: Rendered): string[] => {
    const used = new Set(rendered.history.map((step) => step.ruleId))
    return rules.list().flatMap((rule) => (used.has(rule.id) ? rule.constraints : []))
  }
  const addRewrite = async (
    rendered: Rendered,
    strategy: Candidate["strategy"],
    generation: number,
    parents: readonly string[],
  ): Promise<Candidate | undefined> => {
    const candidateId = contentId("cand", sourceLanguage, rendered.text)
    // Two combinations can give the same text. It is one candidate, and is tested once.
    const known = candidates.get(candidateId)
    if (known !== undefined) return known === original ? undefined : known
    const candidate: Candidate = {
      ...common,
      id: candidateId,
      label:
        strategy === "hypothesis"
          ? rendered.history[0]!.form
          : rendered.history.map((s) => `${s.ruleId} (${s.form})`).join(" + "),
      implementationLanguage: sourceLanguage,
      backend: "bun",
      strategy,
      generation,
      parents,
      history: rendered.history,
      code: rendered.code,
    }
    candidates.set(candidateId, candidate)
    const artifact = moduleArtifact(rendered.text)
    store.saveImplementation(candidateId, rendered.text, artifact)
    artifacts.set(candidateId, artifact)
    const typeErrors = space.typeErrors(rendered)
    const check = {
      candidateId,
      original: originalSession,
      seed,
      constraints: [...new Set([...inputs.constraints, ...ruleConstraints(rendered)])],
      typeErrors,
      inputs: testInputs,
      sameRuntime: true,
      timeoutMs: CALL_TIMEOUT_MS,
    }
    const session = typeErrors.length > 0 ? originalSession : await bench.open(artifact)
    validations.set(candidateId, await validate({ ...check, candidate: session }))
    if (session !== originalSession) await bench.close(session)
    return candidate
  }
  const passed = (candidateId: string): boolean =>
    validations.get(candidateId)?.verdict === "no-counterexample"

  // --- Search -------------------------------------------------------------------------------
  const probe = await originalSession.execute({ args: benchInputs[0]!, timeoutMs: 60_000 })
  const copyEachCall =
    firstDifference(benchInputs[0], probe.observation.argsAfter, "arguments") !== undefined
  const idOfGenome = new Map<string, string>([[genomeKey(space.forms.map(() => 0)), originalId]])
  const screenings: Record<string, Score>[] = []
  const generationIds: string[][] = []
  const size = spaceSize(space.forms)
  const strategyUsed: SearchStrategy =
    definition.strategy !== "auto"
      ? definition.strategy
      : size - 1 <= definition.maxCandidates
        ? "exhaustive"
        : benchmark
          ? "evolve"
          : "random"

  const evaluate = async (
    genomes: readonly Genome[],
    generation: number,
  ): Promise<Map<string, Score>> => {
    report("validating", `generation ${generation + 1}, new candidates: ${genomes.length}`)
    const usable = new Map<string, string>()
    const made: string[] = []
    for (const genome of genomes) {
      signal?.throwIfAborted()
      const rendered = space.render(genome)
      if (rendered === undefined) continue
      const strategy = rendered.history.length > 1 ? "combination" : "rule"
      const parents =
        strategy === "rule"
          ? [originalId]
          : genome.flatMap((form, place) => {
              const alone = genomeKey(genome.map((_f, i) => (i === place ? form : 0)))
              const parent = form === 0 ? undefined : idOfGenome.get(alone)
              return parent === undefined ? [] : [parent]
            })
      const candidate = await addRewrite(rendered, strategy, generation + 1, parents)
      if (candidate === undefined) continue
      idOfGenome.set(genomeKey(genome), candidate.id)
      made.push(candidate.id)
      if (passed(candidate.id)) usable.set(genomeKey(genome), candidate.id)
    }
    generationIds.push([...new Set(made)])
    // Without measuring, every valid candidate counts the same and the search only collects them.
    if (!benchmark) {
      screenings.push({})
      return new Map([...usable.keys()].map((key) => [key, { ns: 0, bytes: 0 }]))
    }
    const subjects: Subject[] = []
    for (const candidateId of new Set(usable.values())) {
      const artifact = artifacts.get(candidateId)!
      const session = await bench.open(artifact)
      subjects.push({ id: candidateId, artifactHash: artifact.hash, session })
    }
    if (subjects.length > 0) report("measuring", `generation ${generation + 1}: a first look`)
    const scores = await screen(subjects, benchInputs, copyEachCall, seed)
    for (const { session } of subjects) await bench.close(session)
    screenings.push(Object.fromEntries(scores))
    return new Map([...usable].map(([key, candidateId]) => [key, scores.get(candidateId)!]))
  }
  const found = await search({
    forms: space.forms,
    strategy: strategyUsed,
    seed,
    maxCandidates: definition.maxCandidates,
    outOfTime,
    evaluate,
  })
  const generations: GenerationRecord[] = found.generations.map(({ front }, index) => ({
    index: index + 1,
    candidateIds: generationIds[index]!,
    frontIds: [...new Set(front.map((key) => idOfGenome.get(key)!))],
    screening: screenings[index]!,
  }))

  // --- Hypotheses and other languages ---------------------------------------------------------
  const always: string[] = []
  for (const { rendered, label } of hypotheses) {
    report("validating", label)
    const candidate = await addRewrite(rendered, "hypothesis", 0, [originalId])
    if (candidate !== undefined) always.push(candidate.id)
  }
  for (const foreign of extras?.candidates ?? []) {
    report("validating", foreign.label)
    const { code, artifact } = await extras!.realize(
      root,
      foreign,
      join(KnowledgeStore.directoryOf(root), "artifacts"),
    )
    const abi = "interface" in foreign ? foreign.interface : undefined
    const candidateId = contentId(
      "cand",
      foreign.language,
      foreign.backend,
      foreign.mode ?? null,
      code,
    )
    if (candidates.has(candidateId)) continue
    candidates.set(candidateId, {
      ...common,
      id: candidateId,
      label: foreign.label,
      implementationLanguage: foreign.language,
      backend: foreign.backend,
      strategy: "hypothesis",
      generation: 0,
      parents: [originalId],
      history: [],
      code,
      ...(abi !== undefined && { interface: abi }),
    })
    store.saveImplementation(candidateId, code, artifact)
    artifacts.set(candidateId, artifact)
    const limited = await foreignInputs(
      foreign,
      testInputs,
      inputs,
      extras!.makesInputs,
      definition,
    )
    const session = await bench.open(artifact)
    validations.set(
      candidateId,
      await validate({
        candidateId,
        original: originalSession,
        candidate: session,
        inputs: limited.inputs,
        seed,
        constraints: [...limited.constraints, NEW_VALUES],
        typeErrors: [],
        sameRuntime: false,
        timeoutMs: CALL_TIMEOUT_MS,
      }),
    )
    await bench.close(session)
    always.push(candidateId)
  }

  // --- Measurement --------------------------------------------------------------------------
  const runs: BenchmarkRun[] = []
  const lastFront = generations.at(-1)?.frontIds ?? []
  const scoreOf = (candidateId: string): number =>
    screenings.find((s) => candidateId in s)?.[candidateId]?.ns ?? Number.POSITIVE_INFINITY
  const screened = [...new Set(screenings.flatMap((s) => Object.keys(s)))]
  // The front first, then the next fastest, so that the report has something to compare it with.
  const others = screened
    .filter((candidateId) => !lastFront.includes(candidateId))
    .sort((a, b) => scoreOf(a) - scoreOf(b))
  const finalists = [...[...lastFront, ...others].slice(0, MAX_FINALISTS), ...always.filter(passed)]
  if (benchmark && finalists.length > 0) {
    report("measuring", `measuring in ${definition.blocks} blocks, candidates: ${finalists.length}`)
    runs.push(
      await measure(bench, finalists, originalId, artifacts, {
        inputs: benchInputs,
        inputSize: definition.inputSize,
        copyEachCall,
        blocks: definition.blocks,
        seed,
      }),
    )
  }

  const list = [...candidates.values()]
  const run = runs.at(-1)
  const record: ExperimentRecord = {
    schemaVersion: SCHEMA_VERSION,
    id,
    status: "completed",
    definition,
    strategyUsed,
    searchSpace: size,
    stoppedBecause: found.stoppedBecause,
    candidates: list,
    validations: [...validations.values()],
    generations,
    runs,
    front: run === undefined ? [] : frontOf(run),
    recommendation:
      benchmark && finalists.length === 0
        ? { kind: "keep-original", reason: "No candidate behaved like the original." }
        : recommend(run, list),
  }
  store.saveExperiment(record, shape)
  report("completed", record.recommendation.reason)
  // A repeated experiment adds its run to the earlier ones.
  return store.experiment(id)
}

/** Measures an experiment's finalists again and adds the run. The source must not have changed. */
export async function repeatBenchmark(
  root: string,
  id: string,
  options: { readonly blocks?: number; readonly inputSize?: number },
  { runtimes, store }: ExperimentTools,
): Promise<ExperimentRecord> {
  const record = store.experiment(id)
  const { definition } = record
  const file = await resolveInside(root, definition.file)
  const project = new Project([file])
  if (sha256(project.text(file)) !== definition.sourceHash) {
    throw new AkashaError("conflict", `${definition.file} has changed since experiment ${id}`)
  }
  const valid = record.validations
    .filter((v) => v.verdict === "no-counterexample")
    .map((v) => v.candidateId)
  const finalists =
    record.runs.at(-1)?.measurements.flatMap((m) => (m.relative ? [m.candidateId] : [])) ??
    valid.slice(0, MAX_FINALISTS)
  if (finalists.length === 0) {
    throw new AkashaError("conflict", `experiment ${id} has no candidate to measure`)
  }
  await using cleanup = new AsyncDisposableStack()
  const extras =
    definition.experimentFile === undefined
      ? undefined
      : cleanup.use(await ExperimentFile.open(root, definition.experimentFile))
  const { seed } = definition
  const inputSize = options.inputSize ?? definition.inputSize
  const inputs = inputsFrom(extras, project, file, definition.functionName, seed)
  const benchInputs = await inputs.make("measure", INPUT_POOL, inputSize)
  const originalId = record.candidates[0]!.id
  const artifacts = new Map(
    [originalId, ...finalists].map((each) => [each, store.implementation(each).artifact]),
  )
  const bench = cleanup.use(new Bench(runtimes, file, artifacts.get(originalId)!))
  const probing = await bench.open(bench.original)
  const probe = await probing.execute({ args: benchInputs[0]!, timeoutMs: 60_000 })
  await bench.close(probing)
  const run = await measure(bench, finalists, originalId, artifacts, {
    inputs: benchInputs,
    inputSize,
    copyEachCall: firstDifference(benchInputs[0], probe.observation.argsAfter) !== undefined,
    blocks: options.blocks ?? definition.blocks,
    seed,
  })
  const shape = findFunctions(project.source(file)).find((f) => f.name === definition.functionName)!
  store.saveExperiment(
    {
      ...record,
      runs: [...record.runs, run],
      front: frontOf(run),
      recommendation: recommend(run, record.candidates),
    },
    shapeHash(project.source(file), shape.declaration),
  )
  return store.experiment(id)
}

/** Keeps only inputs the other side can receive, and says so. */
async function foreignInputs(
  foreign: ForeignCandidate,
  testInputs: readonly unknown[][],
  inputs: Inputs,
  handWritten: boolean,
  { seed, cases }: ExperimentDefinition,
): Promise<{ readonly inputs: readonly unknown[][]; readonly constraints: readonly string[] }> {
  if (foreign.backend !== "process") {
    if (!("interface" in foreign) || foreign.interface === undefined) {
      throw new AkashaError("invalid_input", `${foreign.label} needs an interface`)
    }
    const { params } = foreign.interface
    if (handWritten) return { inputs: testInputs, constraints: inputs.constraints }
    const shapes: Shape[] = shapesOfInterface(params)
    const made = generateInputs(shapes, {
      seed,
      count: cases,
      size: TEST_INPUT_SIZE,
      purpose: "test",
    })
    return { inputs: made, constraints: [`Arguments are ${params.join(", ")}.`] }
  }
  return {
    inputs: testInputs.filter(survivesJson),
    constraints: [...inputs.constraints, JSON_ONLY],
  }
}

interface MeasureOptions {
  readonly inputs: readonly (readonly unknown[])[]
  readonly inputSize: number
  readonly copyEachCall: boolean
  readonly blocks: number
  readonly seed: number
}

async function measure(
  bench: Bench,
  candidateIds: readonly string[],
  originalId: string,
  artifacts: ReadonlyMap<string, Artifact>,
  options: MeasureOptions,
): Promise<BenchmarkRun> {
  const subject = async (id: string): Promise<Subject> => {
    const artifact = artifacts.get(id)!
    return { id, artifactHash: artifact.hash, session: await bench.open(artifact) }
  }
  const original = await subject(originalId)
  const control = await bench.open(bench.original)
  const candidates: Subject[] = []
  for (const id of candidateIds) candidates.push(await subject(id))
  const run = await runBenchmark({ original, control, candidates, ...options })
  for (const { session } of [original, ...candidates]) await bench.close(session)
  await bench.close(control)
  return run
}
