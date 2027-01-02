/** What other programs may import from Akasha. */
export * from "./contracts/index.ts"
export { AkashaError, type AkashaErrorCode } from "./errors.ts"
export type { Evidence } from "./knowledge/store.ts"
export type { ExperimentOptions, ExperimentProgress } from "./lab/experiment.ts"
export { defineExperiment, type ExperimentInput } from "./lab/experiment-file.ts"
export type { ApplyOptions, ApplyResult } from "./refactor/refactor.ts"
export { BUILT_IN_RULES, RuleRegistry } from "./rules/registry.ts"
export type { Rule, RuleContext, RuleForm, RuleMatch } from "./rules/rule.ts"
export type {
  Artifact,
  ExecutionRequest,
  ExecutionResult,
  RuntimeAdapter,
  RuntimeSession,
  RuntimeTarget,
} from "./runtime/adapter.ts"
export { RuntimeRegistry } from "./runtime/registry.ts"
export { Akasha, type Inspection } from "./service.ts"
