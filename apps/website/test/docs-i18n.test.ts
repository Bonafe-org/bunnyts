// The translated site: every translation keeps its English page's code, links and structure,
// every dictionary covers what the English one does, and paths gain and lose their prefix.
import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { Glob } from "bun"
import { commandSpecs } from "../lib/commands"
import { getContentEntries } from "../lib/content"
import { compileDoc, DOCS_NAV, extractToc, FLAT_DOCS, localizedDocsNav } from "../lib/docs"
import { readDocMarkdown } from "../lib/docs-raw"
import { languageAlternates } from "../lib/i18n/alternates"
import { readLocalizedSource } from "../lib/i18n/content"
import { fill, localizedPath, localizeMdxLinks, splitLocale } from "../lib/i18n/paths"
import {
  isBehind,
  sourceHash,
  translationProblems,
  translationStamp,
} from "../lib/i18n/translation-check"
import { CURRICULUM, localizedTracks, uiCopy } from "../lib/i18n/ui"
import { en } from "../lib/i18n/ui/en"
import { FLAT_LESSONS, flattenTracks, TRACKS } from "../lib/learn/curriculum"
import { buildLearnIndexMarkdown, readLessonMarkdown } from "../lib/learn/markdown"
import { LOCALES, type LocaleCode, PREFIXED_LOCALES } from "../lib/locales"
import { createSearchIndex, tokenize } from "../lib/search"
import nextConfig from "../next.config.mjs"

const CONTENT = join(import.meta.dir, "..", "content")
const CODES = PREFIXED_LOCALES.map((locale) => locale.code)

/** Every key path of a dictionary, with the `{placeholders}` each string carries. */
function shape(value: unknown, path = ""): string[] {
  if (typeof value === "string") {
    const holes = [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
    return [`${path} {${holes.join(",")}}`]
  }
  if (Array.isArray(value)) return [`${path}[${value.length}]`]
  if (value && typeof value === "object") {
    return Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([key, child]) => shape(child, path ? `${path}.${key}` : key))
  }
  return [path]
}

describe("translated pages", () => {
  for (const code of CODES) {
    test(`${code}: each translation has an English page and changes only its prose`, async () => {
      const problems: string[] = []
      let count = 0
      for (const section of ["docs", "learn"] as const) {
        const folder = join(CONTENT, "i18n", code, section)
        for await (const file of new Glob("**/*.mdx").scan(folder)) {
          count += 1
          const english = join(CONTENT, section, file)
          if (!existsSync(english)) {
            problems.push(`${section}/${file}: no English page`)
            continue
          }
          const source = await readFile(english, "utf8")
          const translated = await readFile(join(folder, file), "utf8")
          // A translation the English page has moved past is served with a note, and is
          // checked again once it is brought up to date and stamped.
          if (isBehind(source, translated)) continue
          const found = translationProblems(source, translated)
          problems.push(...found.map((problem) => `${section}/${file}: ${problem}`))
          if (translationStamp(translated) === undefined) {
            problems.push(`${section}/${file}: is not stamped`)
          }
        }
      }
      expect(problems).toEqual([])
      expect(count).toBe(FLAT_DOCS.length + FLAT_LESSONS.length)
    })
  }

  test("the check notices a changed code span, link, heading and code block", () => {
    const english = [
      "---",
      "title: Routing",
      "---",
      "",
      "## Verbs",
      "",
      "Call `app.get` or `route.get(path, handler)` as in [the guide](/docs/routing).",
      "",
      "```ts",
      "app.get('/', () => 1)",
      "```",
    ].join("\n")
    const translated = english.replace("title: Routing", "title: Rotas").replace("Call", "Chame")
    expect(translationProblems(english, translated)).toEqual([])
    for (const [from, to] of [
      ["`app.get`", "`app.post`"],
      ["/docs/routing", "/docs/rotas"],
      ["## Verbs", "### Verbs"],
      ["() => 1", "() => 2"],
    ] as const) {
      expect(translationProblems(english, translated.replace(from, to))).not.toEqual([])
    }
    // A formatter may wrap a line inside a code span; that is not a change.
    const wrapped = translated.replace("`route.get(path, handler)`", "`route.get(path,\nhandler)`")
    expect(translationProblems(english, wrapped)).toEqual([])
  })

  test("a stamped translation is behind once its English page changes", () => {
    const english = "# Routing\n\nCall `app.get`.\n"
    const translated = `---\nsourceHash: ${sourceHash(english)}\n---\n\n# Rotas\n\nChame \`app.get\`.\n`
    expect(isBehind(english, translated)).toBe(false)
    expect(isBehind(`${english}\nAnd \`app.post\`.\n`, translated)).toBe(true)
    // Never stamped: not behind, so the structure check still applies to it.
    expect(isBehind(english, "# Rotas\n")).toBe(false)
  })

  test("a page says whether it is translated, behind or missing", async () => {
    expect((await readLocalizedSource("docs", "routing.mdx", "en")).state).toBe("original")
    const translated = await readLocalizedSource("docs", "routing.mdx", "pt-br")
    expect(translated.state).toBe("translated")
    expect(translated.source).toContain(`sourceHash: ${sourceHash(translated.english)}`)
    expect(translated.source).not.toBe(translated.english)
    // Lessons have no frontmatter of their own, and are stamped all the same.
    expect((await readLocalizedSource("learn", "start/setup.mdx", "hi")).state).toBe("translated")
  })

  test("a translated page keeps the English heading ids, so anchors are the same everywhere", async () => {
    const english = await compileDoc(["routing"])
    for (const code of CODES) {
      const doc = await compileDoc(["routing"], code)
      expect(doc?.locale).toBe(code)
      expect(doc?.toc.map((heading) => heading.id)).toEqual(
        english!.toc.map((heading) => heading.id),
      )
      expect(doc?.toc.map((heading) => heading.level)).toEqual(
        english!.toc.map((heading) => heading.level),
      )
    }
    const zh = await compileDoc(["routing"], "zh-cn")
    expect(zh?.toc.map((heading) => heading.text)).not.toEqual(
      english!.toc.map((heading) => heading.text),
    )
  })
})

describe("dictionaries", () => {
  test("every language has the keys and the placeholders of the English one", () => {
    for (const code of CODES) expect(shape(uiCopy(code))).toEqual(shape(en))
  })

  test("the Warren page quotes what its connection box says, in every language", async () => {
    for (const { code } of LOCALES) {
      const { source } = await readLocalizedSource("docs", "warren/live.mdx", code)
      // The last table lists the messages and their causes.
      const rows = source.slice(source.lastIndexOf("| ---")).split("\n").slice(1)
      const quoted = rows
        .filter((row) => row.startsWith("|"))
        .map((row) => row.split("|")[1]!.trim())
      const { absent, blocked, form } = uiCopy(code).warren
      const said = [absent.title, blocked.title, ...Object.values(form.refusals)]
      expect(quoted).toHaveLength(5)
      for (const words of quoted) {
        expect(said.filter((text) => text.toLowerCase().includes(words.toLowerCase()))).not.toEqual(
          [],
        )
      }
    }
  })

  test("the English dictionary names every sidebar group and guide", () => {
    for (const group of DOCS_NAV) {
      expect(Object.keys(en.nav.groups)).toContain(group.title)
      for (const item of group.items) {
        if (!item.packageId) expect(Object.keys(en.nav.titles)).toContain(item.slug)
      }
    }
  })

  test("the sidebar keeps its pages and order in every language", () => {
    for (const code of CODES) {
      const nav = localizedDocsNav(code)
      expect(nav.flatMap((group) => group.items.map((item) => item.href))).toEqual(
        FLAT_DOCS.map((item) => item.href),
      )
      expect(nav.every((group) => group.title.length > 0)).toBe(true)
    }
  })

  test("the curriculum is worded for every track and lesson, item for item", () => {
    for (const code of CODES) {
      const copy = CURRICULUM[code as Exclude<LocaleCode, "en">]
      expect(Object.keys(copy.tracks).sort()).toEqual(TRACKS.map((track) => track.id).sort())
      expect(Object.keys(copy.lessons).sort()).toEqual(FLAT_LESSONS.map((l) => l.id).sort())
      for (const lesson of FLAT_LESSONS) {
        const words = copy.lessons[lesson.id]!
        expect(words.objectives).toHaveLength(lesson.objectives.length)
        expect(words.docs).toHaveLength(lesson.docs.length)
        expect(words.checkpoints?.length).toBe(lesson.checkpoints?.length)
      }
      const localized = flattenTracks(localizedTracks(code))
      expect(localized.map((lesson) => lesson.href)).toEqual(FLAT_LESSONS.map((l) => l.href))
      expect(localized.map((lesson) => lesson.docs.map((doc) => doc.href))).toEqual(
        FLAT_LESSONS.map((lesson) => lesson.docs.map((doc) => doc.href)),
      )
    }
  })

  test("commands keep their grammar and get their words from the dictionary", () => {
    const english = commandSpecs()
    for (const code of CODES) {
      const specs = commandSpecs(uiCopy(code).commands)
      expect(specs.map((spec) => spec.name)).toEqual(english.map((spec) => spec.name))
      expect(specs.map((spec) => spec.usage)).toEqual(english.map((spec) => spec.usage))
    }
    expect(fill("{passed} of {total}", { passed: 2, total: 3 })).toBe("2 of 3")
    expect(fill("{missing} stays", {})).toBe("{missing} stays")
  })
})

describe("paths", () => {
  test("docs and lessons take a prefix; everything else is English only", () => {
    expect(localizedPath("en", "/docs/routing")).toBe("/docs/routing")
    expect(localizedPath("pt-br", "/docs/routing#verb-methods")).toBe(
      "/pt-br/docs/routing#verb-methods",
    )
    expect(localizedPath("zh-cn", "/docs")).toBe("/zh-cn/docs")
    expect(localizedPath("ru", "/learn/start/setup.md")).toBe("/ru/learn/start/setup.md")
    expect(localizedPath("hi", "/docs.md")).toBe("/hi/docs.md")
    expect(localizedPath("pt", "/explorer?view=lifecycle")).toBe("/explorer?view=lifecycle")
    expect(localizedPath("pt", "/playground")).toBe("/playground")
    expect(localizedPath("pt", "/docsify")).toBe("/docsify")
    expect(localizedPath("pt", "https://bun.sh/docs")).toBe("https://bun.sh/docs")
  })

  test("a path splits back into its language and its English path", () => {
    expect(splitLocale("/pt-br/docs/routing")).toEqual({ locale: "pt-br", path: "/docs/routing" })
    expect(splitLocale("/pt/learn")).toEqual({ locale: "pt", path: "/learn" })
    expect(splitLocale("/docs/routing")).toEqual({ locale: "en", path: "/docs/routing" })
    expect(splitLocale("/en/docs")).toEqual({ locale: "en", path: "/en/docs" })
    expect(splitLocale("/pt-br/explorer")).toEqual({ locale: "en", path: "/pt-br/explorer" })
    for (const { code } of LOCALES) {
      expect(splitLocale(localizedPath(code, "/docs/auth"))).toEqual({
        locale: code,
        path: "/docs/auth",
      })
    }
  })

  test("links in a translated page gain the prefix, outside code", () => {
    const source = [
      'See [routing](/docs/routing#verb-methods) and <a href="/learn">Learn</a>.',
      "Open the [Explorer](/explorer) or [Bun](https://bun.sh/docs).",
      "Not `[this](/docs/auth)`.",
      "```md",
      "[nor this](/docs/auth)",
      "```",
    ].join("\n")
    expect(localizeMdxLinks(source, "en")).toBe(source)
    expect(localizeMdxLinks(source, "ru")).toBe(
      source
        .replace("(/docs/routing#verb-methods)", "(/ru/docs/routing#verb-methods)")
        .replace('href="/learn"', 'href="/ru/learn"'),
    )
  })

  test("every language is an alternate of every translated page", () => {
    const alternates = languageAlternates("/docs/routing")
    expect(alternates["x-default"]).toBe("https://bunnyts.bonafe.org/docs/routing")
    expect(alternates["pt-BR"]).toBe("https://bunnyts.bonafe.org/pt-br/docs/routing")
    expect(Object.keys(alternates)).toHaveLength(LOCALES.length + 1)
  })

  test("the Markdown rewrites name exactly the prefixed languages", async () => {
    const rewrites = await nextConfig.rewrites()
    const localized = rewrites.filter((rule: { source: string }) =>
      rule.source.includes(":locale("),
    )
    expect(localized).toHaveLength(4)
    for (const rule of localized) {
      expect(rule.source).toContain(`:locale(${CODES.join("|")})`)
    }
  })
})

describe("translated Markdown and search", () => {
  test("a page's Markdown is translated and links within its language", async () => {
    const english = await readDocMarkdown(["routing"])
    const portuguese = await readDocMarkdown(["routing"], "pt-br")
    expect(portuguese).not.toBe(english)
    expect(portuguese).not.toContain("sourceHash")
    expect(portuguese).toMatch(/\]\(\/pt-br\/docs\//)
    expect(portuguese).not.toMatch(/\]\(\/docs\//)

    const lesson = await readLessonMarkdown("start", "first-route", "ru")
    expect(lesson).toContain("https://bunnyts.bonafe.org/ru/learn/start/first-route")
    expect(lesson).not.toBe(await readLessonMarkdown("start", "first-route"))
    expect(buildLearnIndexMarkdown("hi")).toContain("/hi/learn/start/setup.md")
    expect(buildLearnIndexMarkdown()).not.toContain("/hi/")
  })

  test("each language's search index holds its own words and the English addresses", async () => {
    const english = await getContentEntries()
    for (const code of CODES) {
      const entries = await getContentEntries(code)
      expect(entries.map((entry) => entry.href)).toEqual(english.map((entry) => entry.href))
      const routing = entries.find((entry) => entry.href === "/docs/routing")!
      const original = english.find((entry) => entry.href === "/docs/routing")!
      expect(routing.sections.map((section) => section.id)).toEqual(
        original.sections.map((section) => section.id),
      )
      expect(routing.description).not.toBe(original.description)
    }
  })

  test("Chinese is searched by character, other scripts by word", () => {
    expect(tokenize("路由 and 中间件")).toEqual(["路", "由", "and", "中", "间", "件"])
    expect(tokenize("Маршрутизация запросов")).toEqual(["Маршрутизация", "запросов"])
    expect(tokenize("रूटिंग गाइड")).toEqual(["रूटिंग", "गाइड"])
    const index = createSearchIndex([
      {
        id: "a",
        kind: "doc",
        title: "路由",
        heading: "",
        href: "/docs/routing",
        category: "核心",
        keywords: "",
        text: "把请求交给处理函数",
      },
      {
        id: "b",
        kind: "doc",
        title: "中间件",
        heading: "",
        href: "/docs/middleware",
        category: "核心",
        keywords: "",
        text: "在处理函数前后运行",
      },
    ])
    expect(index.search("路由")[0]?.record.href).toBe("/docs/routing")
    expect(index.search("中间件")[0]?.record.href).toBe("/docs/middleware")
  })

  test("the extracted headings of a translation line up with the English ones", async () => {
    for (const code of CODES) {
      for (const file of ["middleware.mdx", "packages/cors.mdx"]) {
        const { source, english } = await readLocalizedSource("docs", file, code)
        expect(extractToc(source)).toHaveLength(extractToc(english).length)
      }
    }
  })
})
