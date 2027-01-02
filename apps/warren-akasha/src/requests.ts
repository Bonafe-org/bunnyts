/**
 * The input of each kind of task. Unknown fields are refused: a request names code that is already
 * in the project and can never carry code of its own.
 */
import { z } from "zod"

const root = z.string().min(1).max(41)
const path = z.string().min(1).max(1024)
const id = (prefix: string) => z.string().regex(new RegExp(`^${prefix}_[0-9a-f]{8,64}$`))

export const KINDS = {
  analyze: "akasha.analyze",
  experiment: "akasha.experiment",
  report: "akasha.report",
  propose: "akasha.refactor.propose",
  apply: "akasha.refactor.apply",
} as const

export const AnalyzeInput = z.strictObject({ root, path: path.default(".") })

export const ExperimentInput = z.strictObject({
  root,
  file: path,
  functionName: z.string().min(1).max(200).optional(),
  seed: z
    .number()
    .int()
    .min(0)
    .max(2 ** 31)
    .optional(),
  strategy: z.enum(["auto", "exhaustive", "random", "evolve"]).optional(),
  maxCandidates: z.number().int().min(1).max(200).optional(),
  timeBudgetMs: z.number().int().min(1000).max(600_000).optional(),
  cases: z.number().int().min(10).max(10_000).optional(),
  blocks: z.number().int().min(5).max(200).optional(),
  inputSize: z.number().int().min(1).max(1_000_000).optional(),
  benchmark: z.boolean().optional(),
})

export const ReportInput = z.strictObject({ root, experimentId: id("exp") })

export const ProposeInput = z.strictObject({
  root,
  experimentId: id("exp"),
  candidateId: id("cand").optional(),
})

export const ApplyInput = z.strictObject({
  root,
  proposalId: id("prop"),
  patchHash: z.string().regex(/^[0-9a-f]{64}$/),
  /** What the person who approves reads. It has to be the text `patchHash` names. */
  diff: z.string().min(1).max(100_000),
  file: path,
  reason: z.string().max(2000),
})
export type ApplyRequest = z.infer<typeof ApplyInput>
