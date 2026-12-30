// Navigation, related links and code highlighting for the docs platform.
import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { DOCS_NAV, FLAT_DOCS, findNavEntry } from "../lib/docs"
import { highlightCode, parseHighlightLines } from "../lib/highlight"
import { CATEGORY_ORDER } from "../../../packages/cli/src/ui/categories"

const ROOT = join(import.meta.dir, "..")

describe("navigation", () => {
  test("every page appears once, so prev/next and the sitemap never see a duplicate", () => {
    const hrefs = FLAT_DOCS.map((doc) => doc.href)
    expect(new Set(hrefs).size).toBe(hrefs.length)
  })

  test("packages are grouped by the CLI's categories, in the CLI's order", () => {
    const groups = DOCS_NAV.filter((group) => group.section === "packages")
    const titles = groups.map((group) => group.title)
    expect(titles).toEqual(CATEGORY_ORDER.filter((category) => titles.includes(category)))
    expect(groups[0]?.items[0]?.slug).toBe("packages/core")
    for (const group of groups) {
      for (const item of group.items) expect(item.slug.startsWith("packages/")).toBe(true)
    }
  })

  test("a page knows which sidebar it belongs to", () => {
    expect(findNavEntry("routing")?.section).toBe("guides")
    expect(findNavEntry("packages/cors")).toMatchObject({
      section: "packages",
      group: "Auth & Security",
    })
  })
})

describe("related pages", () => {
  test("every `related` slug names a page that exists, and never the page itself", async () => {
    const known = new Set(FLAT_DOCS.map((doc) => doc.slug))
    const files = await Array.fromAsync(new Bun.Glob("**/*.mdx").scan(join(ROOT, "content/docs")))
    let checked = 0
    for (const file of files) {
      const own = file.replaceAll("\\", "/").replace(/\.mdx$/, "")
      const source = await readFile(join(ROOT, "content/docs", file), "utf8")
      const match = /^related:\s*\[([^\]]*)\]\s*$/m.exec(source.split("\n---")[0] ?? "")
      if (!match?.[1]) continue
      for (const slug of match[1].split(",").map((part) => part.trim())) {
        expect(known.has(slug), `${file}: unknown related slug "${slug}"`).toBe(true)
        expect(slug).not.toBe(own)
        checked += 1
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  test("the Markdown twin lists the related pages as links", async () => {
    const cwd = process.cwd()
    process.chdir(ROOT)
    const { readDocMarkdown } = await import("../lib/docs-raw").finally(() => process.chdir(cwd))
    const markdown = await readDocMarkdown(["routing"])
    expect(markdown).toContain("## Related")
    expect(markdown).toContain("[Validation](https://bunnyts.bonafe.org/docs/validation.md)")
    expect(markdown).not.toContain("related: [")
  })
})

describe("code highlighting", () => {
  test("fence meta `{2,4-5}` selects lines; anything else selects none", () => {
    expect([...parseHighlightLines('title="a.ts" {2,4-5}')]).toEqual([2, 4, 5])
    expect(parseHighlightLines('title="a.ts"').size).toBe(0)
    expect(parseHighlightLines(undefined).size).toBe(0)
  })

  test("source is escaped, colored through CSS variables, and marked per line", async () => {
    const html = await highlightCode('const a = "<script>"\nexport default a', "ts", new Set([2]))
    expect(html).not.toContain("<script>")
    // GitHub's default colors, both themes on each token; the stylesheet picks one.
    expect(html).toContain("--shiki-dark:#FF7B72")
    expect(html).toContain("--shiki-light:#CF222E")
    expect(html).not.toMatch(/style="color:/)
    expect(html.match(/class="line/g)).toHaveLength(2)
    expect(html).toContain('class="line line-marked"')
    expect(html).not.toContain("background-color")
  })

  test("an unknown language renders as plain text instead of throwing", async () => {
    expect(await highlightCode("example.com {\n}", "caddy")).toContain("example.com")
  })
})
