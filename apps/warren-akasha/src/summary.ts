/** Shortens what Akasha found to what fits a task result. Everything stays in the project's `.akasha`. */
import type { Analysis, ExperimentRecord } from "bunny-akasha"

const MAX_OPPORTUNITIES = 200
const MAX_CANDIDATES = 50
const MAX_CODE = 2000

const clip = (text: string, most: number): string =>
  text.length <= most ? text : `${text.slice(0, most)}…`

export function summarizeAnalysis({ files, skipped }: Analysis): Record<string, unknown> {
  const opportunities = files.flatMap((file) =>
    file.opportunities.map((found) => ({
      function: found.functionId,
      rule: found.ruleId,
      line: found.range.line,
      summary: found.summary,
    })),
  )
  return {
    files: files.length,
    functions: files.reduce((total, file) => total + file.functions.length, 0),
    opportunities: opportunities.slice(0, MAX_OPPORTUNITIES),
    opportunityCount: opportunities.length,
    skipped: skipped.slice(0, 20),
    skippedCount: skipped.length,
  }
}

export function summarizeExperiment(record: ExperimentRecord): Record<string, unknown> {
  const run = record.runs.at(-1)
  const candidates = record.candidates.slice(0, MAX_CANDIDATES).map((candidate) => {
    const validation = record.validations.find((v) => v.candidateId === candidate.id)
    const measured = run?.measurements.find((m) => m.candidateId === candidate.id)
    return {
      id: candidate.id,
      label: candidate.label,
      strategy: candidate.strategy,
      language: candidate.implementationLanguage,
      backend: candidate.backend,
      code: clip(candidate.code, MAX_CODE),
      ...(validation !== undefined && {
        verdict: validation.verdict,
        cases: validation.cases,
        ...(validation.counterexample !== undefined && {
          counterexample: validation.counterexample,
        }),
        ...(validation.reason !== undefined && { reason: validation.reason }),
      }),
      ...(measured !== undefined && {
        callNs: measured.callNs,
        ...(measured.allocatedBytes !== undefined && { allocatedBytes: measured.allocatedBytes }),
        ...(measured.relative !== undefined && { relative: measured.relative }),
      }),
    }
  })
  return {
    experimentId: record.id,
    status: record.status,
    file: record.definition.file,
    function: record.definition.functionName,
    seed: record.definition.seed,
    recommendation: record.recommendation,
    front: record.front,
    candidates,
    candidateCount: record.candidates.length,
    runs: record.runs.length,
    ...(run !== undefined && {
      measuredOn: run.environment,
      inputSize: run.inputSize,
      noisy: run.noisy,
      control: run.control,
    }),
  }
}
