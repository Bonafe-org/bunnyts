/** Turns records into text for a terminal. */
import type {
  Analysis,
  AstNode,
  Candidate,
  ExperimentRecord,
  Proposal,
  RuleInfo,
} from "../contracts/index.ts"
import type { Evidence } from "../knowledge/store.ts"

export function duration(ns: number): string {
  if (ns < 1e3) return `${ns.toFixed(1)} ns`
  if (ns < 1e6) return `${(ns / 1e3).toFixed(2)} µs`
  return `${(ns / 1e6).toFixed(2)} ms`
}

export function bytes(count: number | undefined): string {
  if (count === undefined) return "not visible"
  if (count < 1024) return `${count} B`
  if (count < 1024 ** 2) return `${(count / 1024).toFixed(1)} KiB`
  return `${(count / 1024 ** 2).toFixed(1)} MiB`
}

const signed = (share: number): string => `${share > 0 ? "+" : ""}${(share * 100).toFixed(1)}%`
const indent = (text: string, by: string): string => text.replaceAll(/^/gm, by)

/** Columns as wide as their widest cell. */
function table(rows: readonly (readonly string[])[]): string {
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((row) => Bun.stringWidth(row[i]!))))
  return rows
    .map((row) =>
      row
        .map((cell, i) => cell + " ".repeat(widths[i]! - Bun.stringWidth(cell)))
        .join("  ")
        .trimEnd(),
    )
    .join("\n")
}

const countOf = (count: number, thing: string): string =>
  `${count} ${thing}${count === 1 ? "" : "s"}`

export function formatAnalysis({ files, skipped }: Analysis): string {
  const lines: string[] = []
  let places = 0
  for (const file of files) {
    if (file.opportunities.length === 0) continue
    lines.push(file.file)
    for (const found of file.opportunities) {
      places++
      const name = found.functionId.split("#")[1]
      lines.push(`  ${found.range.line}:${found.range.column}  ${name}  ${found.ruleId}`)
      lines.push(`      ${found.summary}`)
    }
  }
  const functions = files.reduce((n, file) => n + file.functions.length, 0)
  lines.push(
    `${countOf(files.length, "file")}, ${countOf(functions, "function")}, ${countOf(places, "place")} to look at. Nothing has been tested yet.`,
  )
  for (const { file, reason } of skipped) lines.push(`skipped ${file}: ${reason}`)
  return lines.join("\n")
}

export function formatTree(node: AstNode, depth = 0): string {
  const label = node.label === undefined ? "" : ` ${node.label}`
  const own = `${"  ".repeat(depth)}${node.kind}${label}`
  return [own, ...node.children.map((child) => formatTree(child, depth + 1))].join("\n")
}

export function formatEvidence(found: readonly Evidence[]): string {
  return found
    .map(({ candidate, relative, applies, differs, experimentId }) => {
      const where =
        differs.length === 0
          ? "measured under these conditions"
          : `differs in ${differs.join(", ")}`
      const same = applies.length === 0 ? "" : `; same ${applies.join(", ")}`
      return `${signed(relative)} time  ${candidate.label}  (${experimentId}: ${where}${same})`
    })
    .join("\n")
}

const verdictText = {
  "no-counterexample": "no difference found",
  refuted: "refuted",
  inconclusive: "inconclusive",
}

function formatCandidate(candidate: Candidate, record: ExperimentRecord): string[] {
  const validation = record.validations.find((v) => v.candidateId === candidate.id)
  if (validation === undefined) return []
  const lines = [
    `${candidate.id}  ${candidate.label}`,
    `  ${verdictText[validation.verdict]} in ${validation.cases} inputs`,
  ]
  if (validation.reason !== undefined) lines.push(`  ${validation.reason}`)
  for (const error of validation.typeErrors) lines.push(`  ${error}`)
  const example = validation.counterexample
  if (example !== undefined) {
    lines.push(`  input     ${example.input}`)
    lines.push(`  expected  ${example.expected}`)
    lines.push(`  actual    ${example.actual}`)
    lines.push(`  differs   ${example.where}`)
  }
  return lines
}

export function formatExperiment(record: ExperimentRecord): string {
  const { definition, recommendation } = record
  const run = record.runs.at(-1)
  const lines = [
    `${record.id}  ${definition.file}#${definition.functionName}`,
    `${countOf(record.searchSpace, "combination")}, ${countOf(record.candidates.length - 1, "candidate")}, ${record.strategyUsed} search, stopped: ${record.stoppedBecause}, seed ${definition.seed}`,
    "",
    ...record.candidates.flatMap((candidate) => formatCandidate(candidate, record)),
  ]
  if (run !== undefined) {
    const rows = [["", "time a call", "against the original", "memory a call", "first call"]]
    for (const m of run.measurements) {
      const { label } = record.candidates.find((c) => c.id === m.candidateId)!
      const { relative } = m
      rows.push([
        `${record.front.includes(m.candidateId) ? "*" : " "} ${label}`,
        duration(m.callNs),
        relative === undefined
          ? ""
          : `${signed(relative.estimate)} [${signed(relative.low)}, ${signed(relative.high)}]`,
        bytes(m.allocatedBytes),
        `${m.coldStartMs.toFixed(0)} ms`,
      ])
    }
    const { environment: env, control } = run
    lines.push(
      "",
      table(rows),
      "* nothing else is better in both time and memory",
      `Original against itself: ${signed(control.estimate)} [${signed(control.low)}, ${signed(control.high)}]`,
      `${run.blocks} blocks, inputs of size ${run.inputSize}, Bun ${env.bun}, ${env.platform}, ${env.cpuModel}`,
    )
  }
  const limits = [...new Set(record.validations.flatMap((v) => v.constraints))]
  if (limits.length > 0) {
    lines.push("", "What the checks covered", ...limits.map((limit) => `  ${limit}`))
  }
  const verdict = {
    adopt: `Recommended: ${recommendation.candidateId}`,
    "keep-original": "Keep the original",
    "no-decision": "No decision",
  }[recommendation.kind]
  lines.push("", `${verdict}. ${recommendation.reason}`)
  return lines.join("\n")
}

export function formatProposal(proposal: Proposal): string {
  return [
    `${proposal.id}  ${proposal.state}  ${proposal.file}`,
    proposal.reason,
    "",
    proposal.diff.trimEnd(),
  ].join("\n")
}

export function formatRules(rules: readonly RuleInfo[]): string {
  return rules
    .map((rule) =>
      [
        `${rule.id}  (${rule.category})`,
        `  ${rule.description}`,
        ...[...rule.preconditions, ...rule.constraints].map((text) => indent(text, "  - ")),
      ].join("\n"),
    )
    .join("\n")
}
