/** Reads the arguments, calls the service and prints the answer. Results go to stdout, the rest to stderr. */
import { parseArgs } from "node:util"
import type { ExperimentRecord, SearchStrategy } from "../contracts/index.ts"
import { AkashaError } from "../errors.ts"
import { Akasha } from "../service.ts"
import {
  formatAnalysis,
  formatEvidence,
  formatExperiment,
  formatProposal,
  formatRules,
  formatTree,
} from "./format.ts"
import { HELP } from "./help.ts"

const OPTIONS = {
  root: { type: "string" },
  json: { type: "boolean" },
  function: { type: "string" },
  seed: { type: "string" },
  budget: { type: "string" },
  "time-budget": { type: "string" },
  strategy: { type: "string" },
  cases: { type: "string" },
  blocks: { type: "string" },
  size: { type: "string" },
  "no-bench": { type: "boolean" },
  candidate: { type: "string", multiple: true },
  with: { type: "string" },
  pick: { type: "string" },
  test: { type: "string" },
  help: { type: "boolean", short: "h" },
} as const

const EXPERIMENT = [
  "function",
  "seed",
  "budget",
  "time-budget",
  "strategy",
  "cases",
  "blocks",
  "size",
  "no-bench",
  "candidate",
  "with",
]
/** What each command accepts besides --root, --json and --help. */
const COMMANDS: Readonly<
  Record<string, { readonly argument?: string; readonly options: readonly string[] }>
> = {
  analyze: { argument: "a path", options: [] },
  inspect: { argument: "a file", options: [] },
  rules: { options: [] },
  experiment: { argument: "a file", options: EXPERIMENT },
  optimize: { argument: "a file", options: EXPERIMENT },
  benchmark: { argument: "an experiment id", options: ["blocks", "size"] },
  report: { argument: "an experiment id", options: [] },
  runtimes: { options: [] },
  propose: { argument: "an experiment id", options: ["pick"] },
  approve: { argument: "a proposal id", options: [] },
  apply: { argument: "a proposal id", options: ["test"] },
  rollback: { argument: "a proposal id", options: [] },
}
const STRATEGIES = new Set(["auto", "exhaustive", "random", "evolve"])

class UsageError extends Error {}

type Values = ReturnType<typeof parse>["values"]

function parse(argv: readonly string[]) {
  try {
    return parseArgs({ args: [...argv], options: OPTIONS, allowPositionals: true })
  } catch (error) {
    throw new UsageError((error as Error).message)
  }
}

function whole(
  values: Values,
  name: "seed" | "budget" | "time-budget" | "cases" | "blocks" | "size",
  least: number,
  most: number,
): number | undefined {
  const text = values[name]
  if (text === undefined) return undefined
  const value = Number(text)
  if (!/^\d+$/.test(text) || value < least || value > most) {
    throw new UsageError(`--${name} must be a whole number from ${least} to ${most}`)
  }
  return value
}

/** Leaves out what was not given, so that the defaults stay in one place. */
function given<T extends object>(options: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(
    Object.entries(options).filter(([, value]) => value !== undefined),
  ) as never
}

async function runExperiment(
  akasha: Akasha,
  file: string,
  values: Values,
  signal: AbortSignal,
): Promise<ExperimentRecord> {
  const { strategy } = values
  if (strategy !== undefined && !STRATEGIES.has(strategy)) {
    throw new UsageError(`--strategy must be one of ${[...STRATEGIES].join(", ")}`)
  }
  const seconds = whole(values, "time-budget", 1, 86_400)
  return akasha.experiment({
    file,
    signal,
    ...given({
      functionName: values.function,
      seed: whole(values, "seed", 0, 2 ** 31),
      maxCandidates: whole(values, "budget", 1, 1000),
      timeBudgetMs: seconds === undefined ? undefined : seconds * 1000,
      strategy: strategy as SearchStrategy | "auto" | undefined,
      cases: whole(values, "cases", 10, 100_000),
      blocks: whole(values, "blocks", 5, 1000),
      inputSize: whole(values, "size", 1, 10_000_000),
      benchmark: values["no-bench"] ? false : undefined,
      hypotheses: values.candidate,
      experimentFile: values.with,
    }),
    onProgress: ({ message }) => process.stderr.write(`${message}\n`),
  })
}

interface Answer {
  readonly data: unknown
  readonly text: string
  readonly failed?: boolean
}

async function execute(
  akasha: Akasha,
  command: string,
  argument: string,
  values: Values,
  signal: AbortSignal,
): Promise<Answer> {
  switch (command) {
    case "analyze": {
      const analysis = await akasha.analyze(argument)
      return { data: analysis, text: formatAnalysis(analysis) }
    }
    case "inspect": {
      const found = await akasha.inspect(argument)
      const parts = found.functions.map((fn) => {
        const evidence = formatEvidence(found.evidence[fn.id] ?? [])
        const calls = [...fn.calls, ...fn.externalCalls].join(", ") || "nothing"
        return [
          `${fn.name}${fn.signature}  lines ${fn.range.line}-${fn.range.endLine}, calls ${calls}`,
          formatTree(found.trees[fn.id]!, 1),
          ...(evidence === "" ? [] : ["  Earlier experiments", evidence]),
        ].join("\n")
      })
      const analysis = { schemaVersion: 1, files: [found], skipped: [] } as const
      return { data: found, text: [...parts, formatAnalysis(analysis)].join("\n\n") }
    }
    case "rules": {
      const rules = akasha.describeRules()
      return { data: rules, text: formatRules(rules) }
    }
    case "experiment": {
      const record = await runExperiment(akasha, argument, values, signal)
      return { data: record, text: formatExperiment(record) }
    }
    case "optimize": {
      const record = await runExperiment(akasha, argument, values, signal)
      const text = formatExperiment(record)
      if (record.recommendation.kind !== "adopt") {
        return { data: { experiment: record, proposal: null }, text }
      }
      const proposal = akasha.propose(record.id)
      const next = `The source is unchanged. To change it: akasha approve ${proposal.id}, then akasha apply ${proposal.id}`
      return {
        data: { experiment: record, proposal },
        text: `${text}\n\n${formatProposal(proposal)}\n\n${next}`,
      }
    }
    case "benchmark": {
      const options = given({
        blocks: whole(values, "blocks", 5, 1000),
        inputSize: whole(values, "size", 1, 10_000_000),
      })
      const record = await akasha.benchmark(argument, options)
      return { data: record, text: formatExperiment(record) }
    }
    case "report": {
      const record = akasha.report(argument)
      return { data: record, text: formatExperiment(record) }
    }
    case "runtimes": {
      const status = await akasha.runtimes.status()
      const line = ([name, s]: [
        string,
        { available: boolean; version?: string; reason?: string },
      ]): string => `  ${name.padEnd(8)} ${s.available ? s.version : s.reason}`
      const text = [
        "Adapters",
        ...Object.entries(status.adapters).map(line),
        "Compilers",
        ...Object.entries(status.compilers).map(line),
      ]
      return { data: status, text: text.join("\n") }
    }
    case "propose": {
      const proposal = akasha.propose(argument, values.pick)
      return { data: proposal, text: formatProposal(proposal) }
    }
    case "approve": {
      const proposal = akasha.approve(argument)
      return { data: proposal, text: `${proposal.id} is ${proposal.state}` }
    }
    case "apply": {
      // Split on spaces and run without a shell, so nothing in it is interpreted.
      const testCommand = values.test?.split(/\s+/).filter((part) => part !== "")
      const result = await akasha.apply(argument, testCommand?.length ? { testCommand } : {})
      const { file } = result.proposal
      if (result.test?.passed === false) {
        return {
          data: result,
          text: `The tests failed, so ${file} was put back.\n${result.test.output}`,
          failed: true,
        }
      }
      return {
        data: result,
        text: result.changed ? `Changed ${file}` : `${file} already has this change`,
      }
    }
    default: {
      const proposal = await akasha.rollback(argument)
      return { data: proposal, text: `Put back ${proposal.file}` }
    }
  }
}

export async function main(argv: readonly string[]): Promise<number> {
  const json = argv.includes("--json")
  const fail = (code: string, message: string, exit: number): number => {
    if (json) console.log(JSON.stringify({ error: { code, message } }))
    else console.error(`akasha: ${message}`)
    return exit
  }
  const cancel = new AbortController()
  const onInterrupt = (): void => cancel.abort()
  process.once("SIGINT", onInterrupt)
  try {
    const { values, positionals } = parse(argv)
    const [command, argument, ...extra] = positionals
    if (values.help || command === undefined) {
      console.log(HELP)
      return values.help ? 0 : 2
    }
    const known = Object.hasOwn(COMMANDS, command) ? COMMANDS[command] : undefined
    if (known === undefined) throw new UsageError(`unknown command ${command}; see akasha --help`)
    if (known.argument !== undefined && argument === undefined) {
      throw new UsageError(`${command} needs ${known.argument}`)
    }
    if (extra.length > 0 || (known.argument === undefined && argument !== undefined)) {
      throw new UsageError(`${command} was given too many arguments`)
    }
    for (const name of Object.keys(values)) {
      if (!["root", "json", "help", ...known.options].includes(name)) {
        throw new UsageError(`${command} does not take --${name}`)
      }
    }
    using akasha = new Akasha(values.root ?? process.cwd())
    const answer = await execute(akasha, command, argument ?? "", values, cancel.signal)
    console.log(json ? JSON.stringify(answer.data, null, 2) : answer.text)
    return answer.failed ? 1 : 0
  } catch (error) {
    if (cancel.signal.aborted) return fail("cancelled", "cancelled", 130)
    if (error instanceof UsageError) return fail("usage", error.message, 2)
    if (error instanceof AkashaError) return fail(error.code, error.message, 1)
    throw error
  } finally {
    process.off("SIGINT", onInterrupt)
  }
}
