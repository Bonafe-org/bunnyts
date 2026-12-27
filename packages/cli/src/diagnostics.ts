/** Checks `bunny doctor` makes on dependencies, types, lint setup, and environment variables. */

import { join } from "node:path"
import type { DoctorCheck } from "./commands/doctor.ts"
import { BUNFIG_FILENAME, LINT_RULES, type TsConfig, parseJsonc } from "./config/index.ts"

const readText = (path: string): Promise<string | null> =>
  Bun.file(path)
    .text()
    .catch(() => null)

/** Every version of `name` in a `bun.lock`, oldest first. */
export function lockedVersions(lockfile: string, name: string): readonly string[] {
  const { packages = {} } = parseJsonc(lockfile) as { packages?: Record<string, unknown> }
  const versions = new Set<string>()
  for (const entry of Object.values(packages)) {
    const id = Array.isArray(entry) ? String(entry[0]) : ""
    // `name@1.2.3`, where the name may start with `@` too.
    const at = id.lastIndexOf("@")
    const version = id.slice(at + 1)
    if (id.slice(0, at) === name && /^\d/.test(version)) versions.add(version)
  }
  return [...versions].sort(Bun.semver.order)
}

/** Peers that are too old or new for a component, installed twice, or free to change on install. */
export async function checkPeerVersions(
  cwd: string,
  required: ReadonlyMap<string, string>,
  declared: Readonly<Record<string, string>>,
): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = []
  const lockfile = await readText(join(cwd, "bun.lock"))
  for (const [name, range] of required) {
    const manifest = await readText(join(cwd, "node_modules", name, "package.json"))
    const installed = manifest && (JSON.parse(manifest) as { version?: string }).version
    if (installed && !Bun.semver.satisfies(installed, range)) {
      checks.push({
        id: "peer-version",
        status: "fail",
        message: `${name} ${installed} is installed, but a component needs ${range}`,
        fix: `Run \`bun add "${name}@${range}"\``,
      })
    }
    const versions = lockfile ? lockedVersions(lockfile, name) : []
    if (versions.length > 1) {
      checks.push({
        id: "peer-duplicate",
        status: "warn",
        message: `${name} is installed ${versions.length} times (${versions.join(", ")}), so instances and types from one don't match the other`,
        fix: `Run \`bun why ${name}\` to see what brings each one in`,
      })
    }
    const spec = declared[name]
    if (spec !== undefined && /^(?:|\*|x|latest|next|canary|>=?\s*[\d.]+)$/.test(spec.trim())) {
      checks.push({
        id: "peer-unpinned",
        status: "warn",
        message: `package.json accepts any new version of ${name} ("${spec}"), including breaking ones`,
        fix: `Use a range such as "^${installed || "x.y.z"}"`,
      })
    }
  }
  return checks
}

/**
 * Compiler options that make the inferred client and route types wrong without an error.
 * With `extends`, an option that isn't set here may be set there, so it's not reported.
 */
export function checkInference(config: TsConfig): DoctorCheck[] {
  const options = config.compilerOptions ?? {}
  const off = (name: string) => options[name] === false
  const problems: string[] = []
  if (off("strict") || (options.strict === undefined && config.extends === undefined)) {
    if (options.strictNullChecks !== true) problems.push('"strict": true is missing')
  } else {
    for (const name of ["strictNullChecks", "strictFunctionTypes", "noImplicitAny"]) {
      if (off(name)) problems.push(`"${name}" is turned off`)
    }
  }
  const resolution = String(options.moduleResolution ?? "").toLowerCase()
  if (["node", "node10", "classic"].includes(resolution)) {
    problems.push(`"moduleResolution": "${options.moduleResolution}" ignores package exports`)
  }
  if (problems.length === 0) return []
  return [
    {
      id: "tsconfig-inference",
      status: "warn",
      message: `Inferred route and client types are unreliable: ${problems.join(", ")}`,
      fix: 'Use "strict": true and "moduleResolution": "bundler" in tsconfig.json',
    },
  ]
}

/** The `lint` component does nothing until `bunfig.toml` loads it and names its rules. */
export async function checkLintSetup(cwd: string, baseDir: string): Promise<DoctorCheck> {
  const text = await readText(join(cwd, BUNFIG_FILENAME))
  const wanted = `${baseDir.replace(/^\.\//, "")}/lint/index.ts`
  let lint: { plugins?: readonly unknown[]; rules?: Readonly<Record<string, unknown>> } = {}
  try {
    lint = (Bun.TOML.parse(text ?? "") as { lint?: typeof lint }).lint ?? {}
  } catch {
    return {
      id: "lint-plugin",
      status: "fail",
      message: "bunfig.toml is not valid TOML",
      fix: "Run `bun lint` to see where",
    }
  }
  const loaded = (lint.plugins ?? []).some((p) => String(p).replace(/^\.\//, "") === wanted)
  if (!loaded) {
    return {
      id: "lint-plugin",
      status: "warn",
      message: "The lint component is installed, but bunfig.toml doesn't load it",
      fix: `Add plugins = ["./${wanted}"] under [lint], and its rules under [lint.rules]`,
    }
  }
  const missing = LINT_RULES.map((rule) => `bunny/${rule}`).filter(
    (r) => !(r in (lint.rules ?? {})),
  )
  if (missing.length > 0) {
    return {
      id: "lint-plugin",
      status: "warn",
      message: `bunfig.toml loads the lint component but doesn't mention ${missing.join(", ")}`,
      fix: 'Set each one to "error", or to "off" to say you don\'t want it',
    }
  }
  return { id: "lint-plugin", status: "pass", message: "bunfig.toml loads the lint component" }
}

/**
 * Variables an installed component reads that the app's env schema doesn't mention. Only for apps
 * that validate their environment. It reads the source, so it never runs the app or prints a value.
 */
export async function checkEnvSchema(
  cwd: string,
  baseDir: string,
  variables: ReadonlyMap<string, string>,
): Promise<DoctorCheck[]> {
  if (variables.size === 0) return []
  const own: string[] = []
  const globs = ["*.{ts,tsx,mts,js}", "src/**/*.{ts,tsx,mts,js}"]
  for (const found of globs.flatMap((glob) => [...new Bun.Glob(glob).scanSync({ cwd })])) {
    const path = found.replaceAll("\\", "/")
    if (path.startsWith(`${baseDir}/`) || path.endsWith(".d.ts")) continue
    own.push((await readText(join(cwd, path))) ?? "")
  }
  const schemas = own.filter((source) => /\b(?:defineEnv|createEnv)\s*\(/.test(source))
  if (schemas.length === 0) return []
  const missing = [...variables].filter(
    ([name]) => !own.some((source) => new RegExp(`\\b${name}\\b`).test(source)),
  )
  if (missing.length === 0) return []
  return [
    {
      id: "env-schema",
      status: "warn",
      message: `Not in your env schema, so a missing value is found on first use: ${missing
        .map(([name, component]) => `${name} (${component})`)
        .join(", ")}`,
      fix: "Add them to the schema you pass to defineEnv() or createEnv()",
    },
  ]
}
