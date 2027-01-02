/** Keeps what experiments found in an SQLite file, keyed by content so that nothing is stored twice. */
import { Database } from "bun:sqlite"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import type {
  Analysis,
  BenchmarkRun,
  Candidate,
  ExperimentRecord,
  Proposal,
  ProposalState,
  Validation,
} from "../contracts/index.ts"
import { AkashaError } from "../errors.ts"
import type { Artifact } from "../runtime/adapter.ts"

/** Each entry takes the schema one version further. Released entries never change. */
const MIGRATIONS: readonly string[] = [
  `CREATE TABLE functions (
     id TEXT NOT NULL, shape_hash TEXT NOT NULL, source_hash TEXT NOT NULL,
     info TEXT NOT NULL, PRIMARY KEY (id, shape_hash)
   ) STRICT;
   CREATE TABLE opportunities (
     function_id TEXT NOT NULL, shape_hash TEXT NOT NULL, rule_id TEXT NOT NULL,
     place INTEGER NOT NULL, info TEXT NOT NULL,
     PRIMARY KEY (function_id, shape_hash, rule_id, place)
   ) STRICT;
   CREATE TABLE implementations (
     id TEXT PRIMARY KEY, text TEXT NOT NULL, artifact TEXT NOT NULL
   ) STRICT;
   CREATE TABLE experiments (
     id TEXT PRIMARY KEY, shape_hash TEXT NOT NULL, status TEXT NOT NULL,
     record TEXT NOT NULL
   ) STRICT;
   CREATE INDEX experiments_shape ON experiments (shape_hash);
   CREATE TABLE runs (
     id TEXT PRIMARY KEY, experiment_id TEXT NOT NULL REFERENCES experiments (id),
     started_at TEXT NOT NULL, record TEXT NOT NULL
   ) STRICT;
   CREATE TABLE proposals (
     id TEXT PRIMARY KEY, experiment_id TEXT NOT NULL REFERENCES experiments (id),
     state TEXT NOT NULL, record TEXT NOT NULL, before TEXT NOT NULL, after TEXT NOT NULL
   ) STRICT;`,
]

/** An earlier result for the same code, with what about it does and does not apply here. */
export interface Evidence {
  readonly experimentId: string
  readonly runId: string
  readonly candidate: Candidate
  readonly validation: Validation
  readonly relative: number
  readonly applies: readonly string[]
  readonly differs: readonly string[]
}

export interface EvidenceContext {
  readonly platform: string
  readonly cpuModel: string
  readonly bun: string
  readonly inputSize: number
}

export class KnowledgeStore implements Disposable {
  readonly #db: Database

  /** `directory` is made if it is missing, and tells git to ignore what is in it. */
  constructor(directory: string) {
    mkdirSync(directory, { recursive: true })
    const ignore = join(directory, ".gitignore")
    if (!existsSync(ignore)) writeFileSync(ignore, "*\n")
    this.#db = new Database(join(directory, "akasha.sqlite"), { create: true, strict: true })
    try {
      this.#db.run("PRAGMA busy_timeout = 5000")
      this.#db.run("PRAGMA journal_mode = WAL")
      this.#db.run("PRAGMA synchronous = NORMAL")
      this.#db.run("PRAGMA foreign_keys = ON")
      this.#migrate()
    } catch (error) {
      this.#db.close()
      throw error
    }
  }

  static directoryOf(root: string): string {
    return join(root, ".akasha")
  }

  #migrate(): void {
    this.#db
      .transaction(() => {
        const { user_version: version } = this.#db
          .query<{ user_version: number }, []>("PRAGMA user_version")
          .get()!
        if (version > MIGRATIONS.length) {
          throw new AkashaError(
            "conflict",
            `${dirname(this.#db.filename)} was written by a newer version of Akasha`,
          )
        }
        for (const migration of MIGRATIONS.slice(version)) this.#db.run(migration)
        this.#db.run(`PRAGMA user_version = ${MIGRATIONS.length}`)
      })
      .immediate()
  }

  saveAnalysis(analysis: Analysis): void {
    const addFunction = this.#db.query(
      `INSERT INTO functions (id, shape_hash, source_hash, info) VALUES ($id, $shape, $source, $info)
       ON CONFLICT DO UPDATE SET source_hash = $source, info = $info`,
    )
    const forget = this.#db.query(
      "DELETE FROM opportunities WHERE function_id = $id AND shape_hash = $shape",
    )
    const addOpportunity = this.#db.query(
      `INSERT INTO opportunities (function_id, shape_hash, rule_id, place, info)
       VALUES ($id, $shape, $rule, $place, $info)`,
    )
    this.#db.transaction(() => {
      for (const file of analysis.files) {
        for (const fn of file.functions) {
          const key = { id: fn.id, shape: fn.shapeHash }
          addFunction.run({ ...key, source: file.sourceHash, info: JSON.stringify(fn) })
          forget.run(key)
          file.opportunities
            .filter((found) => found.functionId === fn.id)
            .forEach((found, place) => {
              addOpportunity.run({ ...key, rule: found.ruleId, place, info: JSON.stringify(found) })
            })
        }
      }
    })()
  }

  counts(): Readonly<Record<string, number>> {
    const tables = [
      "functions",
      "opportunities",
      "implementations",
      "experiments",
      "runs",
      "proposals",
    ]
    return Object.fromEntries(
      tables.map((table) => {
        const sql = `SELECT count(*) AS n FROM ${table}`
        return [table, this.#db.query<{ n: number }, []>(sql).get()!.n]
      }),
    )
  }

  /** What a candidate runs as: for a rewrite the whole file, not only the function. */
  saveImplementation(id: string, text: string, artifact: Artifact): void {
    this.#db
      .query(
        `INSERT INTO implementations (id, text, artifact) VALUES ($id, $text, $artifact)
         ON CONFLICT DO UPDATE SET artifact = $artifact`,
      )
      .run({ id, text, artifact: JSON.stringify(artifact) })
  }

  implementation(id: string): { readonly text: string; readonly artifact: Artifact } {
    const row = this.#db
      .query<{ text: string; artifact: string }, { id: string }>(
        "SELECT text, artifact FROM implementations WHERE id = $id",
      )
      .get({ id })
    if (row === null) throw new AkashaError("not_found", `no implementation ${id}`)
    return { text: row.text, artifact: JSON.parse(row.artifact) as Artifact }
  }

  /** Runs are rows of their own, so measuring again adds to an experiment and replaces nothing. */
  saveExperiment(record: ExperimentRecord, shapeHash: string): void {
    const { runs, ...rest } = record
    this.#db.transaction(() => {
      this.#db
        .query(
          `INSERT INTO experiments (id, shape_hash, status, record) VALUES ($id, $shape, $status, $record)
           ON CONFLICT DO UPDATE SET status = $status, record = $record`,
        )
        .run({
          id: record.id,
          shape: shapeHash,
          status: record.status,
          record: JSON.stringify(rest),
        })
      const add = this.#db.query(
        `INSERT INTO runs (id, experiment_id, started_at, record) VALUES ($id, $experiment, $at, $record)
         ON CONFLICT DO NOTHING`,
      )
      for (const run of runs) {
        add.run({
          id: run.id,
          experiment: record.id,
          at: run.startedAt,
          record: JSON.stringify(run),
        })
      }
    })()
  }

  experiment(id: string): ExperimentRecord {
    return this.#experiment(id).record
  }

  shapeOf(experimentId: string): string {
    return this.#experiment(experimentId).shapeHash
  }

  #experiment(id: string): { readonly record: ExperimentRecord; readonly shapeHash: string } {
    const row = this.#db
      .query<{ record: string; shape_hash: string }, { id: string }>(
        "SELECT record, shape_hash FROM experiments WHERE id = $id",
      )
      .get({ id })
    if (row === null) throw new AkashaError("not_found", `no experiment ${id}`)
    const runs = this.#db
      .query<{ record: string }, { id: string }>(
        "SELECT record FROM runs WHERE experiment_id = $id ORDER BY started_at, id",
      )
      .all({ id })
      .map((run) => JSON.parse(run.record) as BenchmarkRun)
    const record = { ...(JSON.parse(row.record) as Omit<ExperimentRecord, "runs">), runs }
    return { record, shapeHash: row.shape_hash }
  }

  /**
   * Earlier results for a function of the same shape. They are evidence for where they were
   * measured: what differs from here is listed, and nothing is called the best.
   */
  evidence(shapeHash: string, here: EvidenceContext): Evidence[] {
    const rows = this.#db
      .query<{ id: string }, { shape: string }>(
        "SELECT id FROM experiments WHERE shape_hash = $shape AND status = 'completed' ORDER BY id",
      )
      .all({ shape: shapeHash })
    return rows.flatMap(({ id }) => {
      const { candidates, validations, runs } = this.experiment(id)
      const run = runs.at(-1)
      if (run === undefined || run.noisy) return []
      const checks: readonly [string, unknown, unknown][] = [
        ["platform", run.environment.platform, here.platform],
        ["processor", run.environment.cpuModel, here.cpuModel],
        ["Bun version", run.environment.bun, here.bun],
        ["input size", run.inputSize, here.inputSize],
      ]
      const applies = checks.filter(([, a, b]) => a === b).map(([name]) => name)
      const differs = checks.filter(([, a, b]) => a !== b).map(([name, a]) => `${name} (${a})`)
      return run.measurements.flatMap(({ candidateId, relative }) => {
        const candidate = candidates.find((c) => c.id === candidateId)
        const validation = validations.find((v) => v.candidateId === candidateId)
        if (candidate === undefined || validation === undefined || relative === undefined) return []
        const found = { experimentId: id, runId: run.id, candidate, validation }
        return [{ ...found, relative: relative.estimate, applies, differs }]
      })
    })
  }

  /** An existing proposal keeps its state: proposing again is not a way around a decision. */
  saveProposal(proposal: Proposal, before: string, after: string): Proposal {
    this.#db
      .query(
        `INSERT INTO proposals (id, experiment_id, state, record, before, after)
         VALUES ($id, $experiment, $state, $record, $before, $after) ON CONFLICT DO NOTHING`,
      )
      .run({
        id: proposal.id,
        experiment: proposal.experimentId,
        state: proposal.state,
        record: JSON.stringify(proposal),
        before,
        after,
      })
    return this.proposal(proposal.id).proposal
  }

  proposal(id: string): {
    readonly proposal: Proposal
    readonly before: string
    readonly after: string
  } {
    const row = this.#db
      .query<
        { record: string; state: ProposalState; before: string; after: string },
        { id: string }
      >("SELECT record, state, before, after FROM proposals WHERE id = $id")
      .get({ id })
    if (row === null) throw new AkashaError("not_found", `no proposal ${id}`)
    const proposal = { ...(JSON.parse(row.record) as Proposal), state: row.state }
    return { proposal, before: row.before, after: row.after }
  }

  /** Moves a proposal on, and fails if someone else moved it first. */
  moveProposal(id: string, from: readonly ProposalState[], to: ProposalState): Proposal {
    const { changes } = this.#db
      .query(
        `UPDATE proposals SET state = $to
         WHERE id = $id AND state IN (SELECT value FROM json_each($from))`,
      )
      .run({ id, to, from: JSON.stringify(from) })
    const { proposal } = this.proposal(id)
    if (changes === 0) {
      throw new AkashaError(
        "conflict",
        `proposal ${id} is ${proposal.state}, not ${from.join(" or ")}`,
      )
    }
    return proposal
  }

  [Symbol.dispose](): void {
    this.#db.close()
  }
}
