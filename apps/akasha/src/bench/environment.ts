/** Describes the machine a measurement was made on, without naming it or its user. */
import { cpus, totalmem } from "node:os"
import type { Environment } from "../contracts/index.ts"
import { PLATFORM } from "../runtime/adapter.ts"

export function describeEnvironment(): Environment {
  const processors = cpus()
  return {
    bun: Bun.version,
    bunRevision: Bun.revision,
    platform: PLATFORM,
    cpuModel: processors[0]?.model.trim() ?? "unknown",
    logicalCpus: processors.length,
    memoryGb: Math.round(totalmem() / 2 ** 30),
  }
}
