/** One handler for each kind of task. They check, call Akasha, and shorten what it says. */
import { createHash } from "node:crypto"
import { Akasha, AkashaError, type Proposal } from "bunny-akasha"
import { PermanentFailure, type TaskContext, type TaskHandler } from "bunny-warren/worker"
import type { z } from "zod"
import { labelOf, type Policy, type RootPolicy } from "./policy.ts"
import {
  AnalyzeInput,
  ApplyInput,
  type ApplyRequest,
  ExperimentInput,
  KINDS,
  ProposeInput,
  ReportInput,
} from "./requests.ts"
import { summarizeAnalysis, summarizeExperiment } from "./summary.ts"
import { uuidFor, type WarrenTasks } from "./warren.ts"

const MAX_DIFF = 100_000
const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex")

type Work<T> = (
  akasha: Akasha,
  input: T,
  ctx: TaskContext,
  root: RootPolicy,
) => Promise<Record<string, unknown>>

/**
 * Reads the input, opens the project it names and runs `work`. What Akasha refuses would be refused
 * again, so it fails the task for good. Anything unexpected may be tried again.
 */
function handler<S extends z.ZodType<{ root: string }>>(
  policy: Policy,
  schema: S,
  work: Work<z.output<S>>,
): TaskHandler {
  return async (ctx) => {
    const parsed = schema.safeParse(ctx.task.input)
    if (!parsed.success) {
      const [issue] = parsed.error.issues
      throw new PermanentFailure(
        `akasha refused the input: ${issue?.path.join(".")} ${issue?.message}`,
      )
    }
    const { root: name } = parsed.data
    const root = Object.hasOwn(policy.roots, name) ? policy.roots[name] : undefined
    if (root === undefined) throw new PermanentFailure(`this worker has no project ${name}`)
    using akasha = new Akasha(root.path)
    try {
      return await work(akasha, parsed.data, ctx, root)
    } catch (error) {
      if (error instanceof AkashaError) {
        throw new PermanentFailure(`akasha (${error.code}): ${error.message}`)
      }
      throw error
    }
  }
}

export function akashaHandlers(
  policy: Policy,
  warren: WarrenTasks,
): Readonly<Record<string, TaskHandler>> {
  return {
    [KINDS.analyze]: handler(policy, AnalyzeInput, async (akasha, { path }) =>
      summarizeAnalysis(await akasha.analyze(path)),
    ),

    [KINDS.experiment]: handler(policy, ExperimentInput, async (akasha, input, ctx) => {
      const { root: _root, ...options } = input
      let told = ""
      const record = await akasha.experiment({
        ...given(options),
        file: input.file,
        signal: ctx.signal,
        // Each message becomes an event in Warren, so only a new stage is worth one.
        onProgress: ({ status, message }) => {
          if (status !== told) ctx.progress({ message: `${status}: ${message}` })
          told = status
        },
      })
      return summarizeExperiment(record)
    }),

    [KINDS.report]: handler(policy, ReportInput, async (akasha, { experimentId }) =>
      summarizeExperiment(akasha.report(experimentId)),
    ),

    [KINDS.propose]: handler(policy, ProposeInput, async (akasha, input, ctx, root) => {
      const proposal = akasha.propose(input.experimentId, input.candidateId)
      if (proposal.diff.length > MAX_DIFF) {
        throw new PermanentFailure("the diff is too long to be reviewed in Warren")
      }
      const result = {
        proposalId: proposal.id,
        state: proposal.state,
        file: proposal.file,
        patchHash: proposal.patchHash,
        reason: proposal.reason,
        diff: proposal.diff,
      }
      if (root.apply === undefined || proposal.state === "applied") return result
      return { ...result, applyTaskId: await askToApply(warren, ctx, input.root, proposal) }
    }),

    [KINDS.apply]: handler(policy, ApplyInput, async (akasha, input, ctx, root) => {
      if (root.apply === undefined) {
        throw new PermanentFailure(`this worker may not change files of ${input.root}`)
      }
      checkPatch(akasha.proposal(input.proposalId), input)
      await requireDecision(warren, ctx)
      akasha.approve(input.proposalId)
      const { test } = root.apply
      const {
        proposal,
        changed,
        test: tested,
      } = await akasha.apply(input.proposalId, test === undefined ? {} : { testCommand: test })
      if (tested?.passed === false) {
        throw new PermanentFailure(
          `the tests failed, so ${proposal.file} was put back: ${tested.output.slice(-1000)}`,
        )
      }
      return {
        proposalId: proposal.id,
        state: proposal.state,
        file: proposal.file,
        changed,
        ...(tested !== undefined && { testsPassed: tested.passed }),
      }
    }),
  }
}

/** Leaves out the fields a request did not give, so that Akasha's defaults apply. */
function given<T extends object>(options: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>
  }
}

/** Puts the change before a person, as a task that Warren holds back until one approves it. */
async function askToApply(
  warren: WarrenTasks,
  ctx: TaskContext,
  root: string,
  proposal: Proposal,
): Promise<string> {
  const input: ApplyRequest = {
    root,
    proposalId: proposal.id,
    patchHash: proposal.patchHash,
    file: proposal.file,
    reason: proposal.reason.slice(0, 2000),
    diff: proposal.diff,
  }
  const { status, task } = await warren.propose(ctx, {
    id: uuidFor(`akasha.apply:${ctx.task.id}:${proposal.id}`),
    kind: KINDS.apply,
    requiredLabels: [labelOf(root)],
    // Somebody approved one attempt at this. Another needs another look.
    maxAttempts: 1,
    input,
  })
  if (status === 403) {
    throw new PermanentFailure(
      `Warren does not let tasks propose ${KINDS.apply}; add it to WARREN_EXECUTION_PROPOSE_KINDS`,
    )
  }
  if ((status !== 200 && status !== 201) || task === undefined) {
    throw new Error(`proposing the change failed with status ${status}`)
  }
  return task.id
}

/** What was approved is the text in the task. It has to be the very patch that would be applied. */
function checkPatch(proposal: Proposal, input: ApplyRequest): void {
  if (sha256(input.diff) !== input.patchHash || proposal.patchHash !== input.patchHash) {
    throw new PermanentFailure("the diff in this task is not the one Akasha would apply")
  }
  if (proposal.file !== input.file) {
    throw new PermanentFailure("the file named in this task is not the one Akasha would change")
  }
}

/**
 * A task a person or a service creates runs without review. So the handler asks Warren whether a
 * person decided on this one, and does nothing if the answer is anything but yes.
 */
async function requireDecision(warren: WarrenTasks, ctx: TaskContext): Promise<void> {
  const { status, task } = await warren.read(ctx, ctx.task.id)
  if (status >= 500 || status === 429) throw new Error(`Warren answered ${status}`)
  if (status !== 200 || task?.id !== ctx.task.id || typeof task.decidedBy !== "string") {
    throw new PermanentFailure(
      `nobody approved this change in Warren; ask for it with ${KINDS.propose}`,
    )
  }
}
