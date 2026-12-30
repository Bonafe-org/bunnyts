/**
 * The palette's terminal grammar: `bunny <command> [argument]`. Parsing is pure, so the same
 * rules can be tested here and run in the browser; every command resolves to a search or a
 * navigation, never to a canned animation.
 */
import type { SearchKind } from "./content/search-records"
import { FLAT_LESSONS, findTrack } from "./learn/curriculum"
import { findTemplate } from "./playground/templates"

export interface CommandSpec {
  readonly name: string
  readonly usage: string
  readonly summary: string
}

export const COMMANDS: readonly CommandSpec[] = [
  { name: "docs", usage: "bunny docs <query>", summary: "Search the guides and packages" },
  { name: "explain", usage: "bunny explain <topic>", summary: "Find the guide for a concept" },
  { name: "add", usage: "bunny add <package>", summary: "Open a package's reference" },
  {
    name: "explore",
    usage: "bunny explore [package | lifecycle]",
    summary: "Open the Architecture Explorer",
  },
  { name: "learn", usage: "bunny learn [track | lesson]", summary: "Open the Learning Center" },
  { name: "play", usage: "bunny play [template]", summary: "Open the playground" },
  { name: "packages", usage: "bunny packages", summary: "Browse every package" },
]

export type CommandAction =
  /** The input is not a command: search for it as typed. */
  | {
      readonly type: "search"
      readonly query: string
      readonly kinds?: readonly SearchKind[]
      /** Match whole pages only, not the sections inside them. */
      readonly pagesOnly?: boolean
    }
  | { readonly type: "navigate"; readonly href: string; readonly label: string }
  /** `bunny` alone or an unknown command: show what can be typed. */
  | { readonly type: "help"; readonly matching: readonly CommandSpec[] }

export interface CommandContext {
  /** Bare package names (`cors`, `auth-jwt`) that have a reference page. */
  readonly packages: readonly string[]
}

const PREFIX = /^bunny(\s+|$)/i

export function isCommandInput(input: string): boolean {
  return PREFIX.test(input.trimStart())
}

export function parseCommand(input: string, context: CommandContext): CommandAction {
  const trimmed = input.trim()
  if (!PREFIX.test(trimmed)) return { type: "search", query: trimmed }

  const [name = "", ...rest] = trimmed.replace(PREFIX, "").split(/\s+/).filter(Boolean)
  const argument = rest.join(" ")
  const command = name.toLowerCase()

  switch (command) {
    case "docs":
      return argument
        ? { type: "search", query: argument }
        : { type: "navigate", href: "/docs", label: "Open the documentation" }
    case "explain":
      return argument
        ? { type: "search", query: argument, kinds: ["doc"], pagesOnly: true }
        : { type: "help", matching: COMMANDS.filter((spec) => spec.name === "explain") }
    case "add": {
      // The real CLI accepts `@bunnyts/cors` as well as `cors`.
      const pkg = argument.toLowerCase().replace(/^@bunnyts\//, "")
      if (!pkg) return { type: "navigate", href: "/docs/packages", label: "Browse every package" }
      return context.packages.includes(pkg)
        ? { type: "navigate", href: `/docs/packages/${pkg}`, label: `Open @bunnyts/${pkg}` }
        : { type: "search", query: pkg, kinds: ["package"] }
    }
    case "explore": {
      const target = argument.toLowerCase().replace(/^@bunnyts\//, "")
      if (!target)
        return { type: "navigate", href: "/explorer", label: "Open the Architecture Explorer" }
      if (target === "lifecycle" || target === "request") {
        return {
          type: "navigate",
          href: "/explorer?view=lifecycle",
          label: "Explore the request lifecycle",
        }
      }
      return context.packages.includes(target)
        ? {
            type: "navigate",
            href: `/explorer?node=${target}`,
            label: `Explore @bunnyts/${target}`,
          }
        : { type: "search", query: target, kinds: ["package", "stage"], pagesOnly: true }
    }
    case "learn": {
      const target = argument.toLowerCase()
      if (!target) return { type: "navigate", href: "/learn", label: "Open the Learning Center" }
      const lesson = FLAT_LESSONS.find((entry) => entry.id === target)
      if (lesson) return { type: "navigate", href: lesson.href, label: `Learn: ${lesson.title}` }
      const first = findTrack(target)?.lessons[0]
      const track = first && FLAT_LESSONS.find((entry) => entry.id === first.id)
      return track
        ? { type: "navigate", href: track.href, label: `Start the "${track.track.title}" track` }
        : { type: "search", query: target, kinds: ["lesson"], pagesOnly: true }
    }
    case "play": {
      const template = findTemplate(argument.toLowerCase())
      return template
        ? {
            type: "navigate",
            href: `/playground?template=${template.id}`,
            label: `Play with the ${template.title} template`,
          }
        : { type: "navigate", href: "/playground", label: "Open the playground" }
    }
    case "packages":
      return { type: "navigate", href: "/docs/packages", label: "Browse every package" }
    default:
      return { type: "help", matching: COMMANDS.filter((spec) => spec.name.startsWith(command)) }
  }
}
