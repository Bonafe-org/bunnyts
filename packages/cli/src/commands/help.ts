/**
 * Top-level and per-command help following clig.dev principles:
 *   - Scannable groups, examples upfront, web docs link
 *   - `bunny <command> --help` and `bunny help <command>` show rich command help
 */

import type { ParsedArgs } from "../args.ts"
import { renderBanner } from "../banner.ts"
import { createUI, resolveMode, suggest } from "../ui/index.ts"
import { readCliVersion } from "./version.ts"

interface CommandHelp {
  readonly usage: string
  readonly summary: string
  readonly options: ReadonlyArray<readonly [string, string]>
  readonly examples: readonly string[]
  readonly docs?: string
}

export const COMMAND_HELP: Readonly<Record<string, CommandHelp>> = {
  init: {
    usage: "bunny init [template] [options]",
    summary:
      "Scaffold a new app. Templates: minimal, api, ai, production, next, next-heroui, desktop, desktop-next.",
    options: [
      ["-t, --template <name>", "Template name"],
      ["-d, --dir <path>", "Target directory"],
      ["--add <a,b,...>", "Extra components to install"],
      ["--alias <alias>", "Import alias (default: @bunnyts)"],
      ["--base-dir <dir>", "Source directory (default: src/bunny)"],
      ["--agent-rules", "Install AGENTS.md"],
      ["--git / --no-git", "Initialize git"],
      ["--no-components", "Skip registry components"],
      ["--offline", "Use the bundled snapshot"],
      ["--no-install", "Skip bun install"],
      ["-y, --yes", "Accept defaults"],
      ["-f, --force", "Overwrite existing files"],
      ["--json", "JSON summary"],
    ],
    examples: [
      "bunny init",
      "bunny init api --dir my-api",
      "bunny init production --dir billing-api --agent-rules -y",
      "bunny init minimal --dir demo --add cors,openapi,auth-jwt",
    ],
    docs: "https://bunnyts.bonafe.org/docs/quick-start",
  },
  add: {
    usage: "bunny add [component...] [options]",
    summary: "Copy components into your repo. No args opens the picker.",
    options: [
      ["-a, --all", "Install every component"],
      ["--info", "Show metadata without installing"],
      ["--view", "Print files without writing"],
      ["--diff", "Preview local diff"],
      ["-n, --dry-run", "Preview changes"],
      ["-f, --force", "Overwrite local edits"],
      ["--install", "Install required peer deps"],
      ["--template <name>", "Add an app layout to this project (next)"],
      ["--offline", "Use the bundled snapshot"],
      ["--json", "JSON outcome"],
    ],
    examples: [
      "bunny add",
      "bunny add cors rate-limit",
      "bunny add openapi --info",
      "bunny add auth-jwt --diff",
      "bunny add testing --install",
    ],
    docs: "https://bunnyts.bonafe.org/docs/registry",
  },
  remove: {
    usage: "bunny remove [component...] [options]",
    summary: "Remove installed components. Alias: rm.",
    options: [
      ["-n, --dry-run", "Preview files to remove"],
      ["-f, --force", "Remove edited or required files"],
      ["-y, --yes", "Skip confirmation"],
      ["--json", "JSON outcome"],
    ],
    examples: ["bunny remove", "bunny remove cors", "bunny rm rate-limit --yes"],
  },
  list: {
    usage: "bunny list [query] [options]",
    summary: "Browse or search the registry. Aliases: search, ls.",
    options: [
      ["--installed", "Only installed components"],
      ["--category <name>", "Filter by category"],
      ["--offline", "Use the bundled snapshot"],
      ["-q, --quiet", "Names only"],
      ["--json", "JSON array"],
    ],
    examples: [
      "bunny list",
      "bunny search auth",
      "bunny list --installed",
      "bunny list --category api",
    ],
  },
  diff: {
    usage: "bunny diff [component...] [options]",
    summary: "Diff local component files against the registry.",
    options: [
      ["--stat", "Counts only, no hunks"],
      ["--full", "Show the full diff"],
      ["--offline", "Use the bundled snapshot"],
      ["--json", "JSON report"],
    ],
    examples: ["bunny diff", "bunny diff core", "bunny diff cors --stat"],
  },
  update: {
    usage: "bunny update [component...] [options]",
    summary: "Update installed components to the latest registry versions.",
    options: [
      ["--check", "Report outdated components"],
      ["-n, --dry-run", "Preview updates"],
      ["-f, --force", "Overwrite local edits"],
      ["--install", "Install missing peer deps"],
      ["-y, --yes", "Skip confirmation"],
      ["--json", "JSON summary"],
    ],
    examples: ["bunny update", "bunny update --check", "bunny update core --yes"],
  },
  doctor: {
    usage: "bunny doctor [options]",
    summary: "Diagnose toolchain, tsconfig, drift, and peer deps.",
    options: [
      ["--fix", "Repair tsconfig paths and DOM libs"],
      ["--offline", "Skip the registry check"],
      ["--json", "JSON report"],
    ],
    examples: ["bunny doctor", "bunny doctor --fix", "bunny doctor --json"],
  },
  dev: {
    usage: "bunny dev [entry] [options]",
    summary: "Run the app with hot reload and typechecking.",
    options: [
      ["--test", "Also run bun test --watch"],
      ["--no-types", "Skip typechecking on reload"],
    ],
    examples: ["bunny dev", "bunny dev src/app.ts --test"],
  },
  build: {
    usage: "bunny build [entry] [options]",
    summary: "Compile a native binary, or emit a JS bundle.",
    options: [
      ["--outDir <dir>", "Output directory (default: dist)"],
      ["--outfile <path>", "Output binary path"],
      ["--bundle", "Emit a JS bundle"],
      ["--minify", "Minify the JS bundle"],
      ["--dts", "Emit .d.ts files"],
      ["--no-trim", "Keep the full Bun runtime"],
      ["--smol", "Smaller GC heap, less RSS"],
      ["--no-compile-runtime", "AOT artifact without the runtime"],
      ["--strict", "Disallow runtime code generation"],
      ["--explain[=<mode>]", "Print AOT diagnostics"],
      ["--aot-order <file>", "Profile-guided layout order"],
      ["--aot-record-order", "Record layout order"],
      ["--json", "JSON summary"],
    ],
    examples: ["bunny build", "bunny build src/app.ts --strict", "bunny build --bundle --minify"],
  },
  routes: {
    usage: "bunny routes [entry] [options]",
    summary: "Print the route graph.",
    options: [
      ["-m, --method <METHOD>", "Filter by HTTP method (GET, POST, etc.)"],
      ["--filter <query>", "Filter by path, name, or tag substring"],
      ["--mcp", "Only show routes annotated for MCP"],
      ["-q, --quiet", "Print `METHOD /path` lines only"],
      ["--json", "Emit the route graph as JSON (schema: /schema/routes.json)"],
    ],
    examples: ["bunny routes", "bunny routes --method POST", "bunny routes --mcp --json"],
  },
  security: {
    usage: "bunny security [entry] [options]",
    summary: "Audit secure-by-default settings.",
    options: [
      ["--check", "Run security audit (default)"],
      ["--json", "Emit JSON audit report for CI"],
    ],
    examples: ["bunny security", "bunny security --check src/app.ts --json"],
  },
  test: {
    usage: "bunny test [entry] [options]",
    summary: "Run route contracts and bun:test.",
    options: [
      ["--aot", "Run bun:test under AOT mode"],
      ["--fuzz", "Run per-route attack corpus (requires @bunnyts/testing)"],
      ["--types", "Also run `bun check`"],
      ["--reporter=junit", "Write JUnit XML report (default: ./test-report.xml)"],
      ["--junit <path>", "Custom JUnit XML output path"],
      ["--json", "Emit JSON results"],
    ],
    examples: ["bunny test", "bunny test --types --fuzz", "bunny test --reporter=junit"],
  },
  typecheck: {
    usage: "bunny typecheck [files...] [options]",
    summary: "Run bun check.",
    options: [
      ["-p <tsconfig>", "Path to tsconfig.json (default: tsconfig.json)"],
      ["--aot", "Enable AOT typecheck mode"],
      ["--explain[=<mode>]", "Print checker diagnostics"],
    ],
    examples: ["bunny typecheck", "bunny typecheck --aot"],
  },
  openapi: {
    usage: "bunny openapi [out] [options]",
    summary: "Emit an OpenAPI spec.",
    options: [
      ["--title <name>", "Override OpenAPI info.title"],
      ["--version <ver>", "Override OpenAPI info.version"],
      ["--openapi-version <v>", "Spec version: 3.1.0, 3.1.1, or 3.2.0"],
      ["--json", "Compact JSON output when writing to stdout"],
    ],
    examples: ["bunny openapi", "bunny openapi ./openapi.json --openapi-version=3.2.0"],
  },
  client: {
    usage: "bunny client <outDir> [entry] [options]",
    summary: "Generate a typed RPC client.",
    options: [
      ["--baseUrl <url>", "Default base URL baked into the client"],
      ["--name <ident>", "Root export name (default: api)"],
      ["--result-types", "Emit Result<T, E> tagged union return types"],
      ["--json", "Emit JSON summary"],
    ],
    examples: ["bunny client ./sdk", "bunny client ./sdk src/app.ts --result-types"],
  },
  check: {
    usage: "bunny check [entry] [options]",
    summary: "Run lint, format, types, security, and doctor together.",
    options: [
      ["--fix", "Fix lint and formatting problems first"],
      ["--skip <a,b,...>", "Leave steps out: lint, format, types, security, doctor"],
      ["--json", "JSON report for CI"],
    ],
    examples: ["bunny check", "bunny check --fix", "bunny check --skip doctor --json"],
  },
  codemod: {
    usage: "bunny codemod [name] [options]",
    summary: "Rewrite your code for a breaking change. No name lists them.",
    options: [
      ["-n, --dry-run", "Show the changes without writing"],
      ["-f, --force", "Run over uncommitted work"],
      ["--json", "JSON outcome"],
    ],
    examples: ["bunny codemod hyper-to-bunny --dry-run", "bunny codemod hyper-to-bunny"],
  },
  mcp: {
    usage: "bunny mcp [entry] [options]",
    summary: "Serve or audit the MCP tool surface.",
    options: [
      ["--audit", "Print the exposed MCP tool surface without serving"],
      ["--manifest", "Write the raw MCP manifest JSON to stdout"],
      ["--port <port>", "Server port (default: 5174)"],
      ["--json", "Emit JSON audit report"],
    ],
    examples: ["bunny mcp --audit", "bunny mcp --port 5174"],
  },
  env: {
    usage: "bunny env [entry] [options]",
    summary: "Validate declared environment variables.",
    options: [
      ["--check", "Validate env and print variable names only (default)"],
      ["--unsafe-print", "Print resolved schema values without redaction"],
      ["--json", "Emit JSON output"],
    ],
    examples: ["bunny env --check", "bunny env --check --json"],
  },
  bench: {
    usage: "bunny bench [entry] [options]",
    summary: "Benchmark latency and throughput.",
    options: [
      ["--path <path>", "Route path to benchmark (default: first route or /)"],
      ["-m, --method <M>", "HTTP method (default: GET)"],
      ["-n <count>", "Measured iterations (default: 20000)"],
      ["--warmup <count>", "Warmup iterations (default: 2000)"],
      ["--p50 <us>", "Target p50 latency in microseconds (default: 250)"],
      ["--p95 <us>", "Target p95 latency in microseconds (default: 800)"],
      ["--tests", "Benchmark every static route in the app"],
      ["--json", "Emit JSON report for CI perf gates"],
    ],
    examples: ["bunny bench --path /health", "bunny bench --tests --json"],
  },
  compress: {
    usage: "bunny compress <dir> [--json]",
    summary: "Precompress static assets.",
    options: [["--json", "Emit JSON summary"]],
    examples: ["bunny compress public"],
    docs: "https://bunnyts.bonafe.org/docs/packages/static",
  },
  version: {
    usage: "bunny version [--json]",
    summary: "Print CLI, Bun, and platform versions.",
    options: [["--json", "Emit JSON version info"]],
    examples: ["bunny version", "bunny -v"],
  },
}

const ALIAS_TO_CANONICAL: Readonly<Record<string, string>> = {
  create: "init",
  rm: "remove",
  search: "list",
  ls: "list",
}

export const HELP_TEXT = `bunny — API framework for Bun

Usage:
  bunny <command> [options]

Getting Started:
  init [template]       Scaffold a new app
  doctor [--fix]        Diagnose project setup

Registry:
  add [component...]    Copy components into your repo
  remove [component...] Remove installed components
  list [query]          Browse or search the registry
  diff [component...]   Diff local files against the registry
  update [component...] Update installed components

Development & Build:
  dev [entry]           Run with hot reload
  build [entry]         Compile a native binary
  test [entry]          Run tests
  check [entry]         Run every quality gate
  typecheck             Run bun check

Inspect & Generate:
  routes [entry]        Print the route graph
  security [entry]      Audit security defaults
  openapi [out]         Emit an OpenAPI spec
  client <out> [entry]  Generate a typed client
  mcp [entry]           Serve or audit MCP tools
  env [entry]           Validate environment variables
  bench [entry]         Benchmark the app
  codemod [name]        Rewrite your code for a breaking change
  compress <dir>        Precompress static assets
  version               Print versions

Global Options:
  -C, --cwd <dir>       Run in <dir>
  -y, --yes             Accept defaults
  -q, --quiet           Minimal output
  --json                JSON output
  --no-color            Disable colors
  -h, --help            Show help

Examples:
  bunny init
  bunny add
  bunny add cors auth-jwt
  bunny doctor --fix

Docs: https://bunnyts.bonafe.org/docs`

export async function runHelp(args?: ParsedArgs, targetCommand?: string): Promise<number> {
  const mode = resolveMode(args?.flags ?? {})
  const ui = createUI(mode)
  const s = ui.out

  const rawTarget = targetCommand ?? args?.positional[0]
  if (rawTarget) {
    const canonical = ALIAS_TO_CANONICAL[rawTarget] ?? rawTarget
    const info = COMMAND_HELP[canonical]
    if (!info) {
      ui.error(`No help entry for "${rawTarget}"`, {
        suggestions: suggest(rawTarget, Object.keys(COMMAND_HELP)),
        hint: `Run ${ui.err.cmd("bunny --help")} to see all commands.`,
      })
      return 2
    }

    console.log(`${s.bold(s.cyan(`bunny ${canonical}`))}  ${s.dim(s.sym.dot)}  ${info.summary}\n`)
    console.log(`${s.bold("Usage:")}\n  ${s.cyan(info.usage)}\n`)
    if (info.options.length > 0) {
      console.log(s.bold("Options:"))
      const optW = Math.max(...info.options.map(([o]) => o.length))
      for (const [opt, desc] of info.options) {
        console.log(`  ${s.cyan(opt.padEnd(optW))}  ${desc}`)
      }
      console.log()
    }
    if (info.examples.length > 0) {
      console.log(s.bold("Examples:"))
      for (const ex of info.examples) console.log(`  ${s.dim("$")} ${s.cyan(ex)}`)
      console.log()
    }
    if (info.docs) {
      console.log(`${s.dim("Docs:")} ${s.underline(info.docs)}`)
    }
    return 0
  }

  if (!s.enabled) {
    console.log(HELP_TEXT)
    return 0
  }

  // Stylized top-level help for color TTYs — opens with the signature BunnyTS banner.
  if (!process.env.CI && !process.env.BUNNY_NO_BANNER) {
    const version = await readCliVersion()
    process.stdout.write(renderBanner(version, { color: s.enabled, unicode: s.unicode }))
  } else {
    console.log(`${s.bold(s.cyan("bunny"))}  ${s.gray(s.sym.dot)}  API framework for Bun\n`)
  }

  const section = (title: string, items: ReadonlyArray<readonly [string, string]>): void => {
    console.log(s.bold(title))
    for (const [cmd, desc] of items) {
      console.log(`  ${s.cyan(cmd.padEnd(22))} ${desc}`)
    }
    console.log()
  }

  console.log(`${s.bold("Usage:")}\n  ${s.cyan("bunny <command> [options]")}\n`)

  section("Getting Started", [
    ["init [template]", "Scaffold a new app"],
    ["doctor [--fix]", "Diagnose project setup"],
  ])
  section("Registry", [
    ["add [component...]", "Copy components into your repo"],
    ["remove [component...]", "Remove installed components"],
    ["list [query]", "Browse or search the registry"],
    ["diff [component...]", "Diff local files against the registry"],
    ["update [component...]", "Update installed components"],
  ])
  section("Development & Build", [
    ["dev [entry]", "Run with hot reload"],
    ["build [entry]", "Compile a native binary"],
    ["test [entry]", "Run tests"],
    ["check [entry]", "Run every quality gate"],
    ["typecheck", "Run bun check"],
  ])
  section("Inspect & Generate", [
    ["routes [entry]", "Print the route graph"],
    ["security [entry]", "Audit security defaults"],
    ["openapi [out]", "Emit an OpenAPI spec"],
    ["client <out> [entry]", "Generate a typed client"],
    ["mcp [entry]", "Serve or audit MCP tools"],
    ["env [entry]", "Validate environment variables"],
    ["bench [entry]", "Benchmark the app"],
    ["codemod [name]", "Rewrite your code for a breaking change"],
    ["compress <dir>", "Precompress static assets"],
    ["version", "Print versions"],
  ])
  section("Global Options", [
    ["-C, --cwd <dir>", "Run in <dir>"],
    ["-y, --yes", "Accept defaults"],
    ["-q, --quiet", "Minimal output"],
    ["--json", "JSON output"],
    ["--no-color", "Disable colors"],
    ["-h, --help", "Show help"],
  ])

  console.log(s.bold("Examples:"))
  console.log(`  ${s.dim("$")} ${s.cyan("bunny init")}`)
  console.log(`  ${s.dim("$")} ${s.cyan("bunny add")}`)
  console.log(`  ${s.dim("$")} ${s.cyan("bunny add cors auth-jwt")}`)
  console.log(`  ${s.dim("$")} ${s.cyan("bunny doctor --fix")}`)
  console.log(`\n${s.dim("Docs:")} ${s.underline("https://bunnyts.bonafe.org/docs")}`)
  return 0
}
