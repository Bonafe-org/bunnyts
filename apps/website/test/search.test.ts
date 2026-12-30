// The content registry, the search index built from it, and the palette's command grammar.
import { beforeAll, describe, expect, test } from "bun:test"
import { join } from "node:path"
import { COMMANDS, isCommandInput, parseCommand } from "../lib/commands"
import type { ContentEntry } from "../lib/content"
import { toSearchRecords } from "../lib/content/search-records"
import { FLAT_DOCS } from "../lib/docs"
import { FLAT_LESSONS } from "../lib/learn/curriculum"
import { createSearchIndex, type SearchIndex } from "../lib/search"

const ROOT = join(import.meta.dir, "..")
let entries: readonly ContentEntry[]
let index: SearchIndex

beforeAll(async () => {
  // The docs directory resolves from the cwd at import time, and CI runs from the repo root.
  const cwd = process.cwd()
  process.chdir(ROOT)
  const { getContentEntries } = await import("../lib/content").finally(() => process.chdir(cwd))
  entries = await getContentEntries()
  index = createSearchIndex(toSearchRecords(entries))
})

describe("content registry", () => {
  test("describes every docs page and lesson once, with the title the page shows", () => {
    expect(entries.map((entry) => entry.href)).toEqual([
      ...FLAT_DOCS.map((doc) => doc.href),
      ...FLAT_LESSONS.map((lesson) => lesson.href),
    ])
    expect(entries.find((entry) => entry.href === "/learn/build/validation")).toMatchObject({
      kind: "lesson",
      category: "Build an API",
      title: "Validate input",
      markdownHref: "/learn/build/validation.md",
    })
    const routing = entries.find((entry) => entry.slug === "routing")
    expect(routing).toMatchObject({ kind: "doc", category: "Core", title: "Routing" })
    expect(routing?.sections[0]).toMatchObject({ id: "verb-methods", heading: "Verb methods" })
    expect(entries.find((entry) => entry.slug === "packages/cors")).toMatchObject({
      kind: "package",
      packageId: "@bunnyts/cors",
      category: "Auth & Security",
    })
  })

  test("section text is prose and code, without MDX or Markdown markup", () => {
    for (const entry of entries) {
      for (const section of entry.sections) {
        expect(section.text).not.toMatch(/```|<\/?[A-Z]\w*|^---/)
      }
    }
  })

  test("search records deep-link to headings that exist in the page", () => {
    const ids = new Set(toSearchRecords(entries).map((record) => record.id))
    expect(ids.size).toBe(toSearchRecords(entries).length)
    expect(ids.has("/docs/routing#verb-methods")).toBe(true)
  })
})

describe("search", () => {
  test("a package is found by display name, import name and bare name", () => {
    for (const query of ["rate limiting", "@bunnyts/rate-limit", "rate-limit"]) {
      expect(index.search(query)[0]?.record.href).toBe("/docs/packages/rate-limit")
    }
  })

  test("a prefix or a small typo still finds the page", () => {
    expect(index.search("valid")[0]?.record.title).toBe("Validation")
    expect(index.search("midleware")[0]?.record.title).toBe("Middleware & Lifecycle")
  })

  test("filters narrow by kind and to whole pages", () => {
    const guides = index.search("auth", { kinds: ["doc"] })
    expect(guides.length).toBeGreaterThan(0)
    expect(guides.every((hit) => hit.record.kind === "doc")).toBe(true)
    const pages = index.search("middleware", { pagesOnly: true })
    expect(pages.every((hit) => hit.record.heading === undefined)).toBe(true)
    expect(pages[0]?.record.href).toBe("/docs/middleware")
  })

  test("an empty or unmatched query returns nothing instead of everything", () => {
    expect(index.search("  ")).toEqual([])
    expect(index.search("zzzzqqqq")).toEqual([])
  })
})

describe("command grammar", () => {
  const context = { packages: ["cors", "auth-jwt"] }

  test("plain text is a search, not a command", () => {
    expect(isCommandInput("bunnyts routing")).toBe(false)
    expect(parseCommand(" routing ", context)).toEqual({ type: "search", query: "routing" })
  })

  test("`bunny docs` searches, and opens the docs when there is nothing to search for", () => {
    expect(parseCommand("bunny docs routes", context)).toEqual({ type: "search", query: "routes" })
    expect(parseCommand("bunny docs", context)).toMatchObject({ type: "navigate", href: "/docs" })
  })

  test("`bunny explain` looks for a guide page", () => {
    expect(parseCommand("bunny explain middleware", context)).toEqual({
      type: "search",
      query: "middleware",
      kinds: ["doc"],
      pagesOnly: true,
    })
  })

  test("`bunny add` opens a known package and searches for an unknown one", () => {
    expect(parseCommand("bunny add cors", context)).toMatchObject({
      type: "navigate",
      href: "/docs/packages/cors",
    })
    expect(parseCommand("BUNNY add @bunnyts/auth-jwt", context)).toMatchObject({
      href: "/docs/packages/auth-jwt",
    })
    expect(parseCommand("bunny add jwt", context)).toEqual({
      type: "search",
      query: "jwt",
      kinds: ["package"],
    })
  })

  test("`bunny explore` opens the explorer, a package in it, or the request lifecycle", () => {
    expect(parseCommand("bunny explore", context)).toMatchObject({ href: "/explorer" })
    expect(parseCommand("bunny explore @bunnyts/cors", context)).toMatchObject({
      type: "navigate",
      href: "/explorer?node=cors",
    })
    expect(parseCommand("bunny explore lifecycle", context)).toMatchObject({
      href: "/explorer?view=lifecycle",
    })
    expect(parseCommand("bunny explore validation", context)).toEqual({
      type: "search",
      query: "validation",
      kinds: ["package", "stage"],
      pagesOnly: true,
    })
  })

  test("`bunny learn` opens the Learning Center, a track's first lesson, or a lesson", () => {
    expect(parseCommand("bunny learn", context)).toMatchObject({ href: "/learn" })
    expect(parseCommand("bunny learn validation", context)).toMatchObject({
      type: "navigate",
      href: "/learn/build/validation",
    })
    expect(parseCommand("bunny learn ship", context)).toMatchObject({
      type: "navigate",
      href: "/learn/ship/testing",
    })
    expect(parseCommand("bunny learn cookies", context)).toEqual({
      type: "search",
      query: "cookies",
      kinds: ["lesson"],
      pagesOnly: true,
    })
  })

  test("`bunny play` opens the playground, on a template when one is named", () => {
    expect(parseCommand("bunny play", context)).toMatchObject({ href: "/playground" })
    expect(parseCommand("bunny play todo", context)).toMatchObject({
      type: "navigate",
      href: "/playground?template=todo",
    })
    expect(parseCommand("bunny play nothing-like-this", context)).toMatchObject({
      href: "/playground",
    })
  })

  test("an unfinished or unknown command lists what can be typed", () => {
    expect(parseCommand("bunny", context)).toEqual({ type: "help", matching: COMMANDS })
    expect(parseCommand("bunny expla", context)).toMatchObject({
      type: "help",
      matching: [{ name: "explain" }],
    })
    expect(parseCommand("bunny nope", context)).toEqual({ type: "help", matching: [] })
  })

  test("every listed command is one the parser handles", () => {
    for (const spec of COMMANDS) {
      expect(parseCommand(`bunny ${spec.name} cors`, context).type).not.toBe("help")
    }
  })
})
