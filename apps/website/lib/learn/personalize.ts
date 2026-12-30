/**
 * What a reader told the Learning Center about their setup, and how that changes the
 * commands and text a lesson shows. Pure: the page, the Markdown twin and search all use it.
 */
import { fill } from "../i18n/paths"
import { en } from "../i18n/ui/en"
import type { UiCopy } from "../i18n/ui/types"

type SetupCopy = UiCopy["learn"]["setup"]

export type Shell = "bash" | "powershell"
export type DeployTarget = "undecided" | "docker" | "fly" | "railway" | "render" | "vercel"

export interface Preferences {
  /** False until the reader has answered the questions once. */
  readonly answered: boolean
  readonly hasBun: boolean
  readonly shell: Shell
  /** The folder `bun create` makes. */
  readonly project: string
  readonly port: number
  readonly deploy: DeployTarget
}

export const DEFAULT_PORT = 3000
export const DEFAULT_PROJECT = "my-api"

export const DEFAULT_PREFERENCES: Preferences = {
  answered: false,
  hasBun: true,
  shell: "bash",
  project: DEFAULT_PROJECT,
  port: DEFAULT_PORT,
  deploy: "undecided",
}

export const SHELLS: readonly { readonly id: Shell; readonly label: string }[] = [
  { id: "bash", label: "macOS or Linux" },
  { id: "powershell", label: "Windows (PowerShell)" },
]

export const DEPLOY_TARGETS: readonly {
  readonly id: DeployTarget
  readonly label: string
  /** The hosting guide; none while undecided. */
  readonly href?: string
}[] = [
  { id: "undecided", label: "Not sure yet" },
  { id: "docker", label: "Docker or a VPS", href: "/docs/hosting/docker" },
  { id: "fly", label: "Fly.io", href: "/docs/hosting/fly" },
  { id: "railway", label: "Railway", href: "/docs/hosting/railway" },
  { id: "render", label: "Render", href: "/docs/hosting/render" },
  { id: "vercel", label: "Vercel", href: "/docs/hosting/vercel" },
]

/**
 * A folder name that is safe to print inside a shell command: it starts with a letter or a
 * digit and holds nothing a shell would interpret.
 */
const PROJECT_NAME = /^[a-z0-9][a-z0-9._-]{0,39}$/

export function isProjectName(value: unknown): value is string {
  return typeof value === "string" && PROJECT_NAME.test(value) && !value.endsWith(".")
}

/** Ports a program can listen on without special rights. */
export function isPort(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1024 && value <= 65535
}

/** Anything can be in storage; every field falls back to its default on its own. */
export function parsePreferences(raw: string | null): Preferences {
  if (!raw) return DEFAULT_PREFERENCES
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== "object" || value === null) return DEFAULT_PREFERENCES
    const stored = value as Record<string, unknown>
    return {
      answered: stored.answered === true,
      hasBun: stored.hasBun !== false,
      shell: SHELLS.some((shell) => shell.id === stored.shell)
        ? (stored.shell as Shell)
        : DEFAULT_PREFERENCES.shell,
      project: isProjectName(stored.project) ? stored.project : DEFAULT_PROJECT,
      port: isPort(stored.port) ? stored.port : DEFAULT_PORT,
      deploy: DEPLOY_TARGETS.some((target) => target.id === stored.deploy)
        ? (stored.deploy as DeployTarget)
        : DEFAULT_PREFERENCES.deploy,
    }
  } catch {
    return DEFAULT_PREFERENCES
  }
}

/** Runs `command` with `PORT` set, unless the port is the one Bun uses anyway. */
function withPort(command: string, { shell, port }: Preferences): string {
  if (port === DEFAULT_PORT) return command
  return shell === "powershell" ? `$env:PORT = "${port}"\n${command}` : `PORT=${port} ${command}`
}

/** `curl` in Windows PowerShell 5 is an alias for another command; `curl.exe` is the real one. */
function curl(url: string, { shell }: Preferences): string {
  return `${shell === "powershell" ? "curl.exe" : "curl"} ${url}`
}

const COMMANDS = {
  "install-bun": ({ shell }) =>
    shell === "powershell"
      ? 'powershell -c "irm bun.sh/install.ps1 | iex"'
      : "curl -fsSL https://bun.sh/install | bash",
  create: ({ project }) => `bun create bunnyts ${project} --template minimal`,
  dev: (prefs) => `cd ${prefs.project}\n${withPort("bun run dev", prefs)}`,
  "call-health": (prefs) => curl(`http://localhost:${prefs.port}/health`, prefs),
  "run-build": (prefs) => withPort("bun run dist/app.js", prefs),
} satisfies Record<string, (prefs: Preferences) => string>

export type CommandId = keyof typeof COMMANDS

export const COMMAND_IDS = Object.keys(COMMANDS) as readonly CommandId[]

export function isCommandId(id: string): id is CommandId {
  return Object.hasOwn(COMMANDS, id)
}

/** The command a lesson shows for `id`, written for this reader. */
export function commandFor(id: CommandId, prefs: Preferences): string {
  return COMMANDS[id](prefs)
}

/**
 * Rewrites a short string from the curriculum (a checkpoint, an objective) for this reader.
 * The curriculum is written with the defaults, so it reads correctly without this.
 */
export function personalizeText(text: string, prefs: Preferences): string {
  return text
    .replaceAll(`localhost:${DEFAULT_PORT}`, `localhost:${prefs.port}`)
    .replaceAll(DEFAULT_PROJECT, prefs.project)
    .replace(/(^|`)curl /g, prefs.shell === "powershell" ? "$1curl.exe " : "$1curl ")
}

/** A deploy target's name: a product name as it is, the two descriptive ones in `copy`'s language. */
export function deployLabel(id: DeployTarget, copy: SetupCopy = en.learn.setup): string {
  if (id === "undecided") return copy.undecided
  if (id === "docker") return copy.dockerOrVps
  return DEPLOY_TARGETS.find((target) => target.id === id)?.label ?? id
}

/** One line that says what the lessons are set up for, in `copy`'s language. */
export function describePreferences(prefs: Preferences, copy: SetupCopy = en.learn.setup): string {
  const deploy = DEPLOY_TARGETS.find((target) => target.id === prefs.deploy)
  return [
    copy.shells[prefs.shell],
    fill(copy.project, { project: prefs.project }),
    fill(copy.port, { port: prefs.port }),
    ...(deploy?.href ? [fill(copy.deployingTo, { host: deployLabel(deploy.id, copy) })] : []),
  ].join(" · ")
}

export type Condition = "bun-missing" | "custom-port" | "powershell"

export function conditionHolds(condition: string, prefs: Preferences): boolean {
  switch (condition) {
    case "bun-missing":
      return !prefs.hasBun
    case "custom-port":
      return prefs.port !== DEFAULT_PORT
    case "powershell":
      return prefs.shell === "powershell"
    default:
      return false
  }
}

const OTHER_SHELL: Preferences = { ...DEFAULT_PREFERENCES, shell: "powershell" }

/**
 * A lesson's MDX with its personal parts written out as plain Markdown, for readers that are
 * not a browser: the `.md` twin, `llms-full.txt`, search. Commands use the defaults, and a
 * command that differs on Windows is followed by its PowerShell form.
 */
export function expandPersonalParts(source: string): string {
  return source
    .replace(/<LearnCommand\s+id="([^"]+)"\s*\/>/g, (whole, id: string) => {
      if (!isCommandId(id)) return whole
      const bash = commandFor(id, DEFAULT_PREFERENCES)
      const powershell = commandFor(id, OTHER_SHELL)
      const block = `\`\`\`bash title="Terminal"\n${bash}\n\`\`\``
      return powershell === bash
        ? block
        : `${block}\n\nIn PowerShell on Windows:\n\n\`\`\`powershell title="PowerShell"\n${powershell}\n\`\`\``
    })
    .replace(/<LearnProject\s*\/>/g, `\`${DEFAULT_PROJECT}\``)
    .replace(/<LearnPort\s*\/>/g, String(DEFAULT_PORT))
    .replace(/<LearnSetupNote\s*\/>\n?/g, "")
    .replace(
      /<LearnDeployNext\s*\/>/g,
      `Each host has its own guide: ${DEPLOY_TARGETS.filter((target) => target.href)
        .map((target) => `[${target.label}](${target.href})`)
        .join(", ")}.`,
    )
    .replace(/<LearnWhen\s+is="([^"]+)"\s+note="([^"]+)">\n?/g, "$2\n")
    .replace(/<\/LearnWhen>\n?/g, "")
}
