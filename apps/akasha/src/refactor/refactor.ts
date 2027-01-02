/**
 * Takes a candidate from evidence to source: propose, approve, apply, roll back. Only `apply` and
 * `rollback` write to the project, and only over the exact text that was reviewed.
 */
import { randomUUID } from "node:crypto"
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { resolveInside } from "../analysis/paths.ts"
import { type Proposal, SCHEMA_VERSION } from "../contracts/index.ts"
import { AkashaError } from "../errors.ts"
import { contentId, sha256 } from "../hash.ts"
import type { KnowledgeStore } from "../knowledge/store.ts"
import { unifiedDiff } from "./diff.ts"

/** Without a candidate, the one the experiment recommends. */
export function propose(
  store: KnowledgeStore,
  experimentId: string,
  candidateId?: string,
): Proposal {
  const record = store.experiment(experimentId)
  const chosen = candidateId ?? record.recommendation.candidateId
  if (chosen === undefined) {
    throw new AkashaError("conflict", `nothing to propose: ${record.recommendation.reason}`)
  }
  const candidate = record.candidates.find((c) => c.id === chosen)
  if (candidate === undefined || candidate.strategy === "original") {
    throw new AkashaError("not_found", `experiment ${experimentId} has no candidate ${chosen}`)
  }
  if (candidate.backend !== "bun") {
    throw new AkashaError(
      "unsupported",
      `${candidate.label} is written in another language. Adopting it changes the architecture: how it is built, shipped and called. Akasha reports it and does not patch it in`,
    )
  }
  const verdict = record.validations.find((v) => v.candidateId === chosen)?.verdict
  if (verdict !== "no-counterexample") {
    throw new AkashaError("conflict", `candidate ${chosen} is ${verdict ?? "not validated"}`)
  }
  const before = store.implementation(candidate.originalId).text
  const after = store.implementation(chosen).text
  const { file } = record.definition
  const diff = unifiedDiff(file, before, after)
  const [beforeHash, afterHash] = [sha256(before), sha256(after)]
  const proposal: Proposal = {
    schemaVersion: SCHEMA_VERSION,
    id: contentId("prop", file, beforeHash, afterHash),
    experimentId,
    candidateId: chosen,
    file,
    beforeHash,
    afterHash,
    patchHash: sha256(diff),
    diff,
    state: "validated",
    reason:
      chosen === record.recommendation.candidateId
        ? record.recommendation.reason
        : "Chosen by hand. The experiment did not recommend it.",
  }
  return store.saveProposal(proposal, before, after)
}

export function approve(store: KnowledgeStore, id: string): Proposal {
  const { proposal } = store.proposal(id)
  if (proposal.state === "approved" || proposal.state === "applied") return proposal
  return store.moveProposal(id, ["validated", "rolled-back"], "approved")
}

const BYTE_ORDER_MARK = "\uFEFF"

/** The text as it was analyzed, and the mark in front of it that the analysis does not see. */
async function readSource(path: string): Promise<{ readonly text: string; readonly mark: string }> {
  let whole: string
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
    whole = decoder.decode(await readFile(path))
  } catch (error) {
    if (!(error instanceof TypeError)) throw error
    throw new AkashaError("unsupported", "the file is not UTF-8, so changing it could damage it")
  }
  const mark = whole.startsWith(BYTE_ORDER_MARK) ? BYTE_ORDER_MARK : ""
  return { text: whole.slice(mark.length), mark }
}

/** Replaces the file in one step, so that no reader ever sees half of it. */
async function replaceFile(path: string, text: string): Promise<void> {
  const temporary = join(dirname(path), `.akasha-${randomUUID()}.tmp`)
  try {
    const { mode } = await stat(path)
    await writeFile(temporary, text, { mode })
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true })
  }
}

export interface ApplyOptions {
  /** Run in the project root after the change. If it fails, the file is put back. */
  readonly testCommand?: readonly string[]
}

export interface ApplyResult {
  readonly proposal: Proposal
  /** False when the file already had the proposed text. */
  readonly changed: boolean
  readonly test?: { readonly passed: boolean; readonly output: string }
}

export async function apply(
  root: string,
  store: KnowledgeStore,
  id: string,
  { testCommand }: ApplyOptions = {},
): Promise<ApplyResult> {
  const { proposal, before, after } = store.proposal(id)
  const path = await resolveInside(root, proposal.file)
  const { text, mark } = await readSource(path)
  const now = sha256(text)
  if (proposal.state === "applied" && now === proposal.afterHash)
    return { proposal, changed: false }
  if (proposal.state !== "approved") {
    throw new AkashaError("not_approved", `proposal ${id} is ${proposal.state}; approve it first`)
  }
  if (now !== proposal.beforeHash && now !== proposal.afterHash) {
    throw new AkashaError("conflict", `${proposal.file} has changed since it was analyzed`)
  }
  const changed = now !== proposal.afterHash
  if (changed) await replaceFile(path, mark + after)
  if (testCommand !== undefined) {
    const test = await runTests(root, testCommand)
    if (!test.passed) {
      if (changed) await replaceFile(path, mark + before)
      return { proposal, changed: false, test }
    }
    return { proposal: store.moveProposal(id, ["approved"], "applied"), changed, test }
  }
  return { proposal: store.moveProposal(id, ["approved"], "applied"), changed }
}

async function runTests(
  root: string,
  command: readonly string[],
): Promise<{ readonly passed: boolean; readonly output: string }> {
  let child: Bun.Subprocess<"ignore", "pipe", "pipe">
  try {
    child = Bun.spawn([...command], { cwd: root, stdin: "ignore", stdout: "pipe", stderr: "pipe" })
  } catch {
    return { passed: false, output: `${command[0]} could not be started` }
  }
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  return { passed: code === 0, output: `${out}${err}`.slice(-4000) }
}

/** Puts the earlier text back, unless the file was edited after the change was applied. */
export async function rollback(root: string, store: KnowledgeStore, id: string): Promise<Proposal> {
  const { proposal, before } = store.proposal(id)
  if (proposal.state === "rolled-back") return proposal
  if (proposal.state !== "applied") {
    throw new AkashaError(
      "conflict",
      `proposal ${id} is ${proposal.state}, so there is nothing to undo`,
    )
  }
  const path = await resolveInside(root, proposal.file)
  const { text, mark } = await readSource(path)
  const now = sha256(text)
  if (now !== proposal.afterHash && now !== proposal.beforeHash) {
    throw new AkashaError("conflict", `${proposal.file} was edited after the change was applied`)
  }
  if (now !== proposal.beforeHash) await replaceFile(path, mark + before)
  return store.moveProposal(id, ["applied"], "rolled-back")
}
