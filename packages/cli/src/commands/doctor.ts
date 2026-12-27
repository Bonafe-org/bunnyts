/**
 * `bunny doctor` — diagnose common project, toolchain, tsconfig, and registry issues.
 *
 * Checks:
 *   - Bun runtime version (>= 1.5.0)
 *   - bunny.config.json & bunny.lock.json
 *   - tsconfig.json path alias (@bunnyts/*) and DOM libs (required for bun --check)
 *   - @types/bun installed in node_modules
 *   - Entry file discoverable (src/app.ts, etc.)
 *   - tsconfig.json options that make inferred types unreliable
 *   - Missing, incompatible, duplicated, or unpinned peers of installed components
 *   - The lint component loaded by bunfig.toml
 *   - Variables of installed components missing from the app's env schema
 *   - Local drift against bunny.lock.json
 *   - Registry reachability
 *
 * Pass `--fix` to automatically repair fixable issues (like tsconfig alias & DOM libs).
 */

import { readFile, stat } from "node:fs/promises"
import { resolve } from "node:path"
import { type ParsedArgs, boolFlag, isJson } from "../args.ts"
import {
  configExists,
  ensureDomLibs,
  readConfig,
  readLock,
  readTsConfig,
  upsertAlias,
  writeTsConfig,
} from "../config/index.ts"
import {
  checkEnvSchema,
  checkInference,
  checkLintSetup,
  checkPeerVersions,
} from "../diagnostics.ts"
import { resolveEntry } from "../entry.ts"
import {
  compareVersions,
  createRegistryClient,
  findUntrackedComponentFiles,
  resolveSafeProjectPath,
  sha256,
} from "../registry/index.ts"
import { createUI, resolveMode, sanitizeTerminal } from "../ui/index.ts"
import { formatShellPeerSpec, isValidPeerDep } from "./add.ts"

type Status = "pass" | "warn" | "fail" | "fixed"

export interface DoctorCheck {
  readonly id: string
  readonly status: Status
  readonly message: string
  readonly fix?: string
}

async function exists(p: string): Promise<boolean> {
  try {
    await stat(p)
    return true
  } catch {
    return false
  }
}

export async function runDoctor(args: ParsedArgs): Promise<number> {
  const mode = resolveMode(args.flags)
  const ui = createUI(mode)
  const autoFix = boolFlag(args.flags, "fix")
  const cwd = process.cwd()
  const checks: DoctorCheck[] = []

  // 1. Bun version
  const bunVersion = typeof Bun !== "undefined" ? Bun.version : null
  if (!bunVersion) {
    checks.push({
      id: "bun-runtime",
      status: "fail",
      message: "Bun runtime not detected",
      fix: "Install Bun >= 1.5.0 from https://bun.sh",
    })
  } else if (compareVersions(bunVersion, "1.5.0") < 0) {
    checks.push({
      id: "bun-runtime",
      status: "fail",
      message: `Bun ${bunVersion} is below minimum 1.5.0`,
      fix: "Run `bun upgrade`",
    })
  } else {
    checks.push({
      id: "bun-runtime",
      status: "pass",
      message: `Bun ${bunVersion} (${process.platform}-${process.arch})`,
    })
  }

  // 2. bunny.config.json
  const hasConfig = await configExists(cwd)
  const config = await readConfig(cwd)
  if (hasConfig) {
    checks.push({
      id: "bunny-config",
      status: "pass",
      message: `bunny.config.json (alias: ${config.alias}, baseDir: ${config.baseDir})`,
    })
  } else {
    checks.push({
      id: "bunny-config",
      status: "warn",
      message: "bunny.config.json not found (using defaults)",
      fix: "Run `bunny init` to initialize this project",
    })
  }

  // 3. tsconfig.json (alias + DOM libs)
  const ts = await readTsConfig(cwd)
  if (!ts) {
    checks.push({
      id: "tsconfig",
      status: "warn",
      message: "tsconfig.json not found",
      fix: "Create tsconfig.json or run `bunny init`",
    })
  } else {
    const aliasCheck = upsertAlias(ts.parsed, config.alias, config.baseDir)
    const domCheck = ensureDomLibs(aliasCheck.config)

    if (!aliasCheck.changed && !domCheck.changed) {
      checks.push({
        id: "tsconfig",
        status: "pass",
        message: `tsconfig.json maps ${config.alias}/* and includes DOM libs`,
      })
    } else if (autoFix) {
      await writeTsConfig(domCheck.config, cwd)
      const fixes = [
        ...(aliasCheck.changed ? [`mapped ${config.alias}/*`] : []),
        ...(domCheck.changed ? ["added DOM + DOM.Iterable to compilerOptions.lib"] : []),
      ]
      checks.push({
        id: "tsconfig",
        status: "fixed",
        message: `Patched tsconfig.json (${fixes.join(", ")})`,
      })
    } else {
      if (aliasCheck.changed) {
        checks.push({
          id: "tsconfig-alias",
          status: "fail",
          message: `tsconfig.json is missing path mapping for "${config.alias}/*"`,
          fix: "Run `bunny doctor --fix`",
        })
      }
      if (domCheck.changed) {
        checks.push({
          id: "tsconfig-dom-lib",
          status: "fail",
          message:
            'tsconfig.json compilerOptions.lib omits "DOM" / "DOM.Iterable" (causes `bun --check` errors in @bunnyts/core)',
          fix: 'Run `bunny doctor --fix` or add "DOM", "DOM.Iterable" to compilerOptions.lib',
        })
      }
    }
  }

  if (ts) checks.push(...checkInference(ts.parsed))

  // 4. @types/bun installed
  const hasBunTypes =
    (await exists(resolve(cwd, "node_modules/@types/bun"))) ||
    (await exists(resolve(cwd, "node_modules/bun-types")))
  checks.push(
    hasBunTypes
      ? { id: "bun-types", status: "pass", message: "@types/bun installed" }
      : {
          id: "bun-types",
          status: "fail",
          message: "@types/bun is not installed in node_modules",
          fix: "Run `bun install` (or `bun add -D @types/bun`)",
        },
  )

  // 5. Entry file
  const entry = await resolveEntry([], cwd)
  checks.push(
    entry
      ? { id: "entry", status: "pass", message: `Entry file found (${entry})` }
      : {
          id: "entry",
          status: "warn",
          message: "No entry file found (checked src/app.ts, app.ts, src/index.ts, index.ts)",
          fix: "Create src/app.ts exporting a BunnyTS instance",
        },
  )

  // 6. Installed components, drift, and peer deps
  const lock = await readLock(cwd)
  const installedNames = Object.keys(lock.components).sort()
  if (installedNames.length === 0) {
    checks.push({
      id: "components",
      status: "warn",
      message: "No registry components recorded in bunny.lock.json",
      fix: "Run `bunny add core`",
    })
  } else {
    let missingFiles = 0
    let driftedFiles = 0
    let unsafeFiles = 0
    for (const name of installedNames) {
      const comp = lock.components[name]!
      for (const f of comp.files) {
        const abs = await resolveSafeProjectPath(cwd, f.path)
        if (abs === null) {
          unsafeFiles++
          continue
        }
        if (!(await exists(abs))) {
          missingFiles++
          continue
        }
        const raw = await readFile(abs, "utf8")
        if ((await sha256(raw)) !== f.sha256) driftedFiles++
      }
    }
    if (unsafeFiles > 0) {
      checks.push({
        id: "components",
        status: "fail",
        message: `${unsafeFiles} lockfile path(s) point outside the project root`,
        fix: "Inspect bunny.lock.json and remove tampered or invalid file paths",
      })
    } else if (missingFiles > 0) {
      checks.push({
        id: "components",
        status: "fail",
        message: `${installedNames.length} component(s) installed, ${missingFiles} file(s) missing on disk`,
        fix: `Run \`bunny add ${installedNames.join(" ")}\` to restore missing files`,
      })
    } else if (driftedFiles > 0) {
      checks.push({
        id: "components",
        status: "warn",
        message: `${installedNames.length} component(s) installed (${driftedFiles} locally customized file(s))`,
        fix: "Run `bunny diff` to inspect local edits",
      })
    } else {
      checks.push({
        id: "components",
        status: "pass",
        message: `${installedNames.length} component(s) installed and clean (${installedNames.join(", ")})`,
      })
    }

    const untracked = await findUntrackedComponentFiles(cwd, config.baseDir, lock)
    if (untracked.length > 0) {
      const files = untracked.flatMap((u) => u.files).map((p) => sanitizeTerminal(p))
      const preview =
        files.slice(0, 3).join(", ") + (files.length > 3 ? `, and ${files.length - 3} more` : "")
      checks.push({
        id: "untracked-files",
        status: "warn",
        message: `${files.length} untracked file(s) inside installed component directories (${preview})`,
        fix: "Review and remove files not listed in bunny.lock.json if left over from an earlier upgrade",
      })
    }

    // Check required peer deps against package.json
    const client = createRegistryClient({ url: config.registryUrl, offline: true })
    let declared: Record<string, string> = {}
    try {
      const pkg = JSON.parse(await readFile(resolve(cwd, "package.json"), "utf8")) as {
        dependencies?: Record<string, string>
        devDependencies?: Record<string, string>
        peerDependencies?: Record<string, string>
      }
      declared = { ...pkg.peerDependencies, ...pkg.devDependencies, ...pkg.dependencies }
    } catch {
      // no package.json
    }
    const missingPeers: { readonly dep: string; readonly ver: string }[] = []
    const peers = new Map<string, string>()
    const variables = new Map<string, string>()
    for (const name of installedNames) {
      const manifest = await client.getComponent(name).catch(() => null)
      if (!manifest) continue
      for (const variable of Object.keys(manifest.envVars ?? {})) variables.set(variable, name)
      for (const [dep, ver] of Object.entries(manifest.peerDeps)) {
        peers.set(dep, ver)
        if (!Object.hasOwn(declared, dep) && !(await exists(resolve(cwd, "node_modules", dep)))) {
          missingPeers.push({ dep, ver })
        }
      }
    }
    if (missingPeers.length > 0) {
      const shellSpecs = missingPeers
        .filter(({ dep, ver }) => isValidPeerDep(dep, ver))
        .map(({ dep, ver }) => formatShellPeerSpec(dep, ver))
      checks.push({
        id: "peer-deps",
        status: "fail",
        message: `Missing required peer dependency(s): ${missingPeers.map(({ dep, ver }) => `${dep}@${ver}`).join(", ")}`,
        ...(shellSpecs.length > 0 && { fix: `Run \`bun add ${shellSpecs.join(" ")}\`` }),
      })
    } else {
      checks.push({
        id: "peer-deps",
        status: "pass",
        message: "All required component peer dependencies are satisfied",
      })
    }
    checks.push(...(await checkPeerVersions(cwd, peers, declared)))
    checks.push(...(await checkEnvSchema(cwd, config.baseDir, variables)))
    if (installedNames.includes("lint")) checks.push(await checkLintSetup(cwd, config.baseDir))
  }

  // 7. Registry reachability (skipped if --offline)
  if (!boolFlag(args.flags, "offline")) {
    const t0 = performance.now()
    const client = createRegistryClient({ url: config.registryUrl, noFallback: true })
    const reachable = await client
      .getIndex()
      .then((idx) => idx.components.length)
      .catch(() => null)
    const elapsed = Math.round(performance.now() - t0)
    if (reachable !== null) {
      checks.push({
        id: "registry",
        status: "pass",
        message: `Registry ${config.registryUrl} reachable (${reachable} components, ${elapsed}ms)`,
      })
    } else {
      checks.push({
        id: "registry",
        status: "warn",
        message: `Registry ${config.registryUrl} unreachable (offline snapshot fallback active)`,
        fix: "Check network connection or BUNNY_REGISTRY_URL",
      })
    }
  }

  const failed = checks.filter((c) => c.status === "fail")
  const warned = checks.filter((c) => c.status === "warn")
  const fixed = checks.filter((c) => c.status === "fixed")
  const passed = checks.filter((c) => c.status === "pass")

  if (isJson(args.flags)) {
    console.log(
      JSON.stringify(
        {
          ok: failed.length === 0,
          checks,
          summary: {
            pass: passed.length,
            fixed: fixed.length,
            warn: warned.length,
            fail: failed.length,
          },
        },
        null,
        2,
      ),
    )
    return failed.length === 0 ? 0 : 1
  }

  const s = ui.out
  console.log(`${s.bold("bunny doctor")}\n`)
  for (const c of checks) {
    const badge =
      c.status === "pass"
        ? s.green(`${s.sym.ok} PASS`)
        : c.status === "fixed"
          ? s.cyan(`${s.sym.ok} FIX `)
          : c.status === "warn"
            ? s.yellow(`${s.sym.warn} WARN`)
            : s.red(`${s.sym.fail} FAIL`)
    console.log(`  ${badge}  ${s.dim(c.id.padEnd(18))} ${c.message}`)
    if (c.fix) {
      console.log(`          ${" ".repeat(18)} ${s.dim("fix:")} ${c.fix}`)
    }
  }

  console.log(
    `\n${s.dim("summary:")} ${s.green(`${passed.length} pass`)}${fixed.length > 0 ? `, ${s.cyan(`${fixed.length} fixed`)}` : ""}${warned.length > 0 ? `, ${s.yellow(`${warned.length} warn`)}` : ""}${failed.length > 0 ? `, ${s.red(`${failed.length} fail`)}` : `, ${s.dim("0 fail")}`}`,
  )
  return failed.length === 0 ? 0 : 1
}
