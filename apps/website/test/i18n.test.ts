import { describe, expect, test } from "bun:test"
import sitemap from "../app/sitemap"
import { LANDING_COPY, landingCopy } from "../lib/landing-copy"
import { fill, placeholders } from "../lib/landing-copy/format"
import { landingAlternates, landingMetadata } from "../lib/landing-meta"
import { LOCALES, landingLocale, landingPath } from "../lib/locales"

/** Every string in a dictionary, by its dotted path. */
function strings(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]]
  if (value === null || typeof value !== "object") return []
  return Object.entries(value).flatMap(([key, child]) =>
    strings(child, path ? `${path}.${key}` : key),
  )
}

const english = new Map(strings(landingCopy("en")))
const translated = LOCALES.filter(({ code }) => code !== "en")

describe("locales", () => {
  test("English has no prefix and every other language has its own", () => {
    expect(landingPath("en")).toBe("/")
    expect(landingPath("pt-br")).toBe("/pt-br")
    expect(new Set(LOCALES.map(({ code }) => landingPath(code))).size).toBe(LOCALES.length)
  })

  test("a path is a landing page only in a published language", () => {
    expect(landingLocale("/")).toBe("en")
    expect(landingLocale("/zh-cn")).toBe("zh-cn")
    expect(landingLocale("/hi/")).toBe("hi")
    // English lives at the root, so `/en` is not a second copy of it.
    expect(landingLocale("/en")).toBeUndefined()
    expect(landingLocale("/docs")).toBeUndefined()
    expect(landingLocale("/pt-br/docs")).toBeUndefined()
  })
})

describe("landing copy", () => {
  test.each(translated)("$code translates every line", ({ code }) => {
    const lines = new Map(strings(LANDING_COPY[code]))
    // Ordinal endings differ by language, so only the lines themselves have to match up.
    const required = [...english.keys()].filter((path) => !path.includes("ordinalSuffix"))
    for (const path of required) {
      expect(lines.get(path)?.trim(), `${code}: ${path}`).toBeTruthy()
    }
    for (const path of lines.keys()) {
      if (!path.includes("ordinalSuffix")) expect(english.has(path), `${code}: ${path}`).toBe(true)
    }
  })

  test.each(translated)("$code keeps the placeholders of the English line", ({ code }) => {
    for (const [path, line] of strings(LANDING_COPY[code])) {
      const allowed = placeholders(english.get(path) ?? "")
      for (const name of placeholders(line)) {
        expect(allowed, `${code}: ${path} uses {${name}}`).toContain(name)
      }
    }
  })

  test.each(translated)("$code keeps the values a line cannot do without", ({ code }) => {
    const { performance, ecosystem, labels, footer } = LANDING_COPY[code]
    for (const suite of Object.values(performance.suites)) {
      expect(suite.measure).toContain("{value}")
    }
    for (const name of ["rank", "count"]) expect(performance.standing).toContain(`{${name}}`)
    for (const name of ["cpu", "bun", "node", "workers", "connections"]) {
      expect(performance.footnote).toContain(`{${name}}`)
    }
    expect(ecosystem.exploreAll).toContain("{count}")
    expect(labels.copyCommand).toContain("{command}")
    expect(footer.builtOn).toContain("{upstream}")
    expect(footer.designBy).toContain("{studio}")
  })

  test("fill replaces known placeholders and leaves the rest", () => {
    expect(fill("{rank}{suffix} of {count}", { rank: 1, suffix: "st", count: 12 })).toBe(
      "1st of 12",
    )
    expect(fill("{a} {b}", { a: "x" })).toBe("x {b}")
  })
})

describe("landing metadata", () => {
  test("every language names all the others, and English is the fallback", () => {
    const alternates = landingAlternates()
    expect(Object.keys(alternates).sort()).toEqual(
      [...LOCALES.map(({ tag }) => tag), "x-default"].sort(),
    )
    expect(alternates["x-default"]).toBe("https://bunnyts.bonafe.org")
    expect(alternates["pt-BR"]).toBe("https://bunnyts.bonafe.org/pt-br")
  })

  test.each(LOCALES)("$code is canonical at its own address", ({ code }) => {
    const meta = landingMetadata(code)
    const url = `https://bunnyts.bonafe.org${code === "en" ? "" : `/${code}`}`
    expect(meta.alternates?.canonical).toBe(url)
    expect(meta.openGraph?.url).toBe(url)
    expect(meta.description).toBe(landingCopy(code).meta.description)
  })

  test("the sitemap lists the landing page once per language", () => {
    const urls = sitemap().map((entry) => entry.url)
    for (const { code } of LOCALES) {
      expect(urls).toContain(`https://bunnyts.bonafe.org${code === "en" ? "" : `/${code}`}`)
    }
  })
})
