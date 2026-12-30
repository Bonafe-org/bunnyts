/** Prints a finished experiment and writes its record. */

import { resolve } from "node:path"
import { type ExperimentRecord, printRecord, writeRecord } from "./experiment.ts"

export const ROOT = resolve(import.meta.dir, "../..")

/** `LAB_OUT` redirects the record, so scheduled runs never rewrite the committed one. */
export async function save(record: ExperimentRecord): Promise<void> {
  printRecord(record)
  const folder = process.env.LAB_OUT ?? resolve(ROOT, "docs/experiments/results")
  const out = resolve(folder, `${record.id}.json`)
  await writeRecord(record, out)
  console.log(`wrote ${out}`)
}

/** Milliseconds from starting a command to its exit. Fails unless it ends with one of `codes`. */
export async function timeCommand(
  command: readonly string[],
  cwd: string,
  codes: readonly number[] = [0],
): Promise<number> {
  const started = Bun.nanoseconds()
  const child = Bun.spawn([...command], { cwd, stdout: "pipe", stderr: "pipe" })
  // Read as it comes, or a full pipe would stop the command.
  const output = Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()])
  const code = await child.exited
  const elapsed = (Bun.nanoseconds() - started) / 1e6
  if (!codes.includes(code)) {
    throw new Error(`${command.join(" ")} ended with ${code}\n${(await output).join("")}`)
  }
  return elapsed
}
