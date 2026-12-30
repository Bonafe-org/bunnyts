/**
 * The palette's terminal grammar: `bunny <command> [argument]`. Parsing is pure, so the same
 * rules can be tested here and run in the browser; every command resolves to a search or a
 * navigation, never to a canned animation.
 */
import type { SearchKind } from "./content/search-records"
import { fill } from "./i18n/paths"
import { en } from "./i18n/ui/en"
import type { UiCopy } from "./i18n/ui/types"
import { flattenTracks, TRACKS, type Track } from "./learn/curriculum"
import { findTemplate } from "./playground/templates"

export interface CommandSpec {
  readonly name: string
  readonly usage: string
  readonly summary: string
}

const USAGES = [
  { name: "docs", usage: "bunny docs <query>" },
  { name: "explain", usage: "bunny explain <topic>" },
  { name: "add", usage: "bunny add <package>" },
  { name: "explore", usage: "bunny explore [package | lifecycle]" },
  { name: "learn", usage: "bunny learn [track | lesson]" },
  { name: "play", usage: "bunny play [template]" },
  { name: "packages", usage: "bunny packages" },
] as const

/** The commands with their summaries in a language. The grammar itself is the same in all. */
export function commandSpecs(copy: UiCopy["commands"] = en.commands): readonly CommandSpec[] {
  return USAGES.map((spec) => ({ ...spec, summary: copy.summaries[spec.name] ?? "" }))
}

export const COMMANDS: readonly CommandSpec[] = commandSpecs()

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
  /** The labels' language; English when absent. */
  readonly copy?: UiCopy["commands"]
  /** The curriculum in that language, for lesson and track titles; English when absent. */
  readonly tracks?: readonly Track[]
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
  const copy = context.copy ?? en.commands
  const specs = commandSpecs(copy)

  switch (command) {
    case "docs":
      return argument
        ? { type: "search", query: argument }
        : { type: "navigate", href: "/docs", label: copy.openDocs }
    case "explain":
      return argument
        ? { type: "search", query: argument, kinds: ["doc"], pagesOnly: true }
        : { type: "help", matching: specs.filter((spec) => spec.name === "explain") }
    case "add": {
      // The real CLI accepts `@bunnyts/cors` as well as `cors`.
      const pkg = argument.toLowerCase().replace(/^@bunnyts\//, "")
      if (!pkg) return { type: "navigate", href: "/docs/packages", label: copy.browsePackages }
      return context.packages.includes(pkg)
        ? {
            type: "navigate",
            href: `/docs/packages/${pkg}`,
            label: fill(copy.openPackage, { name: `@bunnyts/${pkg}` }),
          }
        : { type: "search", query: pkg, kinds: ["package"] }
    }
    case "explore": {
      const target = argument.toLowerCase().replace(/^@bunnyts\//, "")
      if (!target) return { type: "navigate", href: "/explorer", label: copy.openExplorer }
      if (target === "lifecycle" || target === "request") {
        return {
          type: "navigate",
          href: "/explorer?view=lifecycle",
          label: copy.exploreLifecycle,
        }
      }
      return context.packages.includes(target)
        ? {
            type: "navigate",
            href: `/explorer?node=${target}`,
            label: fill(copy.explorePackage, { name: `@bunnyts/${target}` }),
          }
        : { type: "search", query: target, kinds: ["package", "stage"], pagesOnly: true }
    }
    case "learn": {
      const target = argument.toLowerCase()
      if (!target) return { type: "navigate", href: "/learn", label: copy.openLearn }
      const lessons = flattenTracks(context.tracks ?? TRACKS)
      const lesson = lessons.find((entry) => entry.id === target)
      if (lesson) {
        return {
          type: "navigate",
          href: lesson.href,
          label: fill(copy.learnLesson, { title: lesson.title }),
        }
      }
      const track = lessons.find((entry) => entry.track.id === target)
      return track
        ? {
            type: "navigate",
            href: track.href,
            label: fill(copy.startTrack, { title: track.track.title }),
          }
        : { type: "search", query: target, kinds: ["lesson"], pagesOnly: true }
    }
    case "play": {
      const template = findTemplate(argument.toLowerCase())
      return template
        ? {
            type: "navigate",
            href: `/playground?template=${template.id}`,
            label: fill(copy.playTemplate, { title: template.title }),
          }
        : { type: "navigate", href: "/playground", label: copy.openPlayground }
    }
    case "packages":
      return { type: "navigate", href: "/docs/packages", label: copy.browsePackages }
    default:
      return { type: "help", matching: specs.filter((spec) => spec.name.startsWith(command)) }
  }
}
