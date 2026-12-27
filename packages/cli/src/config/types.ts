/**
 * Shapes for `bunny.config.json` (project-level config) and
 * `bunny.lock.json` (per-component install state).
 *
 * Both files live at the project root next to `package.json`.
 */

export interface BunnyConfig {
  /** JSON Schema URL — auto-injected, makes editor tooling work. */
  readonly $schema?: string
  /** Base URL of the registry. Default: `https://bunnyts.bonafe.org`. */
  readonly registryUrl: string
  /** Where components are written, relative to project root. Default: `src/bunny`. */
  readonly baseDir: string
  /**
   * Import alias for installed components. The string `"relative"` means
   * the CLI will rewrite all `@bunnyts/*` imports to relative paths instead.
   * Default: `@bunnyts`.
   */
  readonly alias: string
  /** Reserved for future TSX/JSX-aware components. */
  readonly tsx?: boolean
  /** Optional: pin every install to this exact registry version (CI use case). */
  readonly pinVersions?: boolean
}

export interface LockedFile {
  /** Path relative to project root (already resolved through `baseDir`). */
  readonly path: string
  /** SHA-256 of file contents AS WRITTEN (post import-rewrite). */
  readonly sha256: string
}

export interface LockedComponent {
  readonly version: string
  /** When this component was installed/updated (ISO-8601). */
  readonly installedAt: string
  /** Which alias was used at install time (may differ from current config). */
  readonly alias: string
  /** Files installed by this component, in stable sorted order. */
  readonly files: readonly LockedFile[]
}

export interface BunnyLock {
  readonly schema: 1
  readonly registryUrl: string
  readonly components: Readonly<Record<string, LockedComponent>>
}

export const CONFIG_FILENAME = "bunny.config.json"
export const LOCK_FILENAME = "bunny.lock.json"

export const DEFAULT_REGISTRY_URL = "https://bunnyts.bonafe.org"
export const DEFAULT_BASE_DIR = "src/bunny"
export const DEFAULT_ALIAS = "@bunnyts"
export const SCHEMA_URL = "https://bunnyts.bonafe.org/schema.json"

export const DEFAULT_CONFIG: BunnyConfig = {
  $schema: SCHEMA_URL,
  registryUrl: DEFAULT_REGISTRY_URL,
  baseDir: DEFAULT_BASE_DIR,
  alias: DEFAULT_ALIAS,
}
