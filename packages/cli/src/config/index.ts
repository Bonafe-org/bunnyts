/** Public surface for `bunny.config.json` + `bunny.lock.json` IO. */

export type { BunnyConfig, BunnyLock, LockedComponent, LockedFile } from "./types.ts"
export {
  CONFIG_FILENAME,
  DEFAULT_ALIAS,
  DEFAULT_BASE_DIR,
  DEFAULT_CONFIG,
  DEFAULT_REGISTRY_URL,
  LOCK_FILENAME,
  SCHEMA_URL,
} from "./types.ts"
export { BUNFIG_FILENAME, LINT_RULES, lintBunfig, writeLintBunfig } from "./bunfig.ts"
export {
  configExists,
  configPath,
  defaultConfig,
  emptyLock,
  lockPath,
  readConfig,
  readLock,
  writeConfig,
  writeLock,
} from "./io.ts"
export {
  ensureDomLibs,
  parseJsonc,
  patchTsConfig,
  readTsConfig,
  upsertAlias,
  writeTsConfig,
} from "./tsconfig.ts"
export type { TsConfig } from "./tsconfig.ts"
