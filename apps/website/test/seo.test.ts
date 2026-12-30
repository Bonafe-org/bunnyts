import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import robots from "../app/robots"
import sitemap from "../app/sitemap"
import { landingCopy } from "../lib/landing-copy"
import { landingMetadata } from "../lib/landing-meta"
import { DESCRIPTION, HOME_TITLE, OG_IMAGE, pageMetadata } from "../lib/site"

const ROOT = join(import.meta.dir, "..")

describe("crawling", () => {
  test("robots.txt allows everything and points at the sitemap", () => {
    expect(robots()).toEqual({
      rules: { userAgent: "*", allow: "/" },
      sitemap: "https://bunnyts.bonafe.org/sitemap.xml",
    })
  })

  test("the sitemap lists every docs file exactly once", async () => {
    const urls = sitemap().map((entry) => entry.url)
    expect(new Set(urls).size).toBe(urls.length)

    const files = await Array.fromAsync(new Bun.Glob("**/*.mdx").scan(join(ROOT, "content/docs")))
    for (const file of files) {
      // Bun.Glob yields backslashes on Windows; URLs always use forward slashes.
      const slug = file.replaceAll("\\", "/").replace(/\.mdx$/, "")
      expect(urls).toContain(`https://bunnyts.bonafe.org/docs${slug === "index" ? "" : `/${slug}`}`)
    }
  })
})

describe("metadata", () => {
  test("the homepage metadata uses the hero copy", () => {
    const { hero, meta } = landingCopy("en")
    expect(`${hero.lead} ${hero.rest}`).toBe(`${HOME_TITLE.replace("BunnyTS — ", "")}.`)
    expect(meta.description).toBe(DESCRIPTION)
    expect(landingMetadata("en").title).toEqual({ absolute: HOME_TITLE })
  })

  test("a page's social URL matches its canonical", () => {
    const meta = pageMetadata({ title: "Routing", description: "d", path: "/docs/routing" })
    expect(meta.alternates?.canonical).toBe("https://bunnyts.bonafe.org/docs/routing")
    expect(meta.openGraph?.url).toBe("https://bunnyts.bonafe.org/docs/routing")
    expect(meta.openGraph?.videos).toBeUndefined()
  })

  test("the homepage card is rendered by the og route, not a committed image", () => {
    expect(OG_IMAGE.url).toBe("/og/home")
    expect(OG_IMAGE).toMatchObject({ width: 1200, height: 630 })
  })

  test("Markdown pages name the HTML page as canonical", async () => {
    // The docs directory resolves from the cwd at import time, and CI runs from the repo root.
    const cwd = process.cwd()
    process.chdir(ROOT)
    const { GET } = await import("../app/api/docs-md/[[...slug]]/route").finally(() =>
      process.chdir(cwd),
    )
    const res = await GET(new Request("http://localhost/"), {
      params: Promise.resolve({ slug: ["benchmarks"] }),
    })
    expect(res.headers.get("link")).toBe(
      '<https://bunnyts.bonafe.org/docs/benchmarks>; rel="canonical"',
    )
    const body = await res.text()
    expect(body).toContain("| BunnyTS | Bun AOT |")
    expect(body).not.toContain("<BenchmarkTable")
  })
})
