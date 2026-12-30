// The Architecture Explorer's data: generated from the registry, and checked against the source.
import { beforeAll, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { type ExplorerView, fileSummary, getExplorerViews } from "../lib/architecture"
import { LIFECYCLE_EDGES, LIFECYCLE_STAGES, STANDALONE_APPS } from "../lib/architecture-meta"
import { lifecycleSearchRecords } from "../lib/content/search-records"
import { FLAT_DOCS } from "../lib/docs"
import { loadManifests } from "../lib/manifests"
import { REPO_URL } from "../lib/site"
import { createSearchIndex } from "../lib/search"

const REPO_ROOT = join(import.meta.dir, "..", "..", "..")
let views: readonly ExplorerView[]
let packages: ExplorerView
let lifecycle: ExplorerView

beforeAll(async () => {
  views = await getExplorerViews()
  packages = views.find((view) => view.id === "packages")!
  lifecycle = views.find((view) => view.id === "lifecycle")!
})

describe("package graph", () => {
  test("every registry component is a node, and nothing else is", async () => {
    const { components } = await loadManifests()
    expect(packages.nodes.map((node) => node.id).sort()).toEqual(
      components.map((component) => component.name).sort(),
    )
  })

  test("edges are the registry's dependencies, between nodes that exist", async () => {
    const { components } = await loadManifests()
    const ids = new Set(packages.nodes.map((node) => node.id))
    for (const edge of packages.edges) {
      expect(ids.has(edge.source)).toBe(true)
      expect(ids.has(edge.target)).toBe(true)
    }
    const expected = components.flatMap((component) =>
      component.registryDeps.map((dep) => `${component.name}->${dep}`),
    )
    expect(packages.edges.map((edge) => edge.id).sort()).toEqual(expected.sort())
    // Only edges to core are hidden by default.
    for (const edge of packages.edges) {
      expect(edge.kind).toBe(edge.target === "core" ? "implicit" : "dependency")
    }
  })

  test("every node sits under its category's heading, and no two overlap", () => {
    const seen = new Set<string>()
    for (const node of packages.nodes) {
      const spot = `${node.x},${node.y}`
      expect(seen.has(spot)).toBe(false)
      seen.add(spot)

      const above = packages.headings
        .filter((heading) => heading.x === node.x && heading.y < node.y)
        .sort((a, b) => b.y - a.y)[0]
      expect(above?.text).toBe(node.group)
    }
    expect(packages.headings.map((heading) => heading.text)).toEqual([...packages.groups])
  })

  test("source links point at folders that exist, and docs links at pages that exist", () => {
    const pages = new Set(FLAT_DOCS.map((doc) => doc.href))
    for (const node of packages.nodes) {
      const source = node.links.find((link) => link.label === "Source")
      expect(source?.href.startsWith(`${REPO_URL}/tree/main/`)).toBe(true)
      const dir = source!.href.replace(`${REPO_URL}/tree/main/`, "")
      expect(existsSync(join(REPO_ROOT, dir))).toBe(true)

      for (const link of node.links.filter((candidate) => !candidate.external)) {
        expect(pages.has(link.href)).toBe(true)
      }
    }
  })

  test("items that select another node name a node in the same view", () => {
    for (const view of views) {
      const ids = new Set(view.nodes.map((node) => node.id))
      for (const node of view.nodes) {
        for (const item of node.lists.flatMap((list) => list.items)) {
          if (item.node) expect(ids.has(item.node)).toBe(true)
        }
      }
    }
  })

  test("standalone apps are in the repository and import nothing from @bunnyts", async () => {
    for (const app of STANDALONE_APPS) {
      const manifest = join(REPO_ROOT, app.source, "package.json")
      expect(existsSync(manifest)).toBe(true)
      expect(await readFile(manifest, "utf8")).not.toContain('"@bunnyts/')
    }
  })
})

describe("request lifecycle", () => {
  test("every stage names a function that is in the file it points at", async () => {
    for (const stage of LIFECYCLE_STAGES) {
      const file = join(REPO_ROOT, stage.source)
      expect(existsSync(file)).toBe(true)
      // `hooks.derive` is found as `.derive`; a plain name must appear as a whole word.
      const name = stage.symbol.slice(stage.symbol.lastIndexOf(".") + 1)
      expect(await readFile(file, "utf8")).toMatch(new RegExp(`\\b${name}\\b`))
    }
  })

  test("guides linked from stages exist", () => {
    const pages = new Set(FLAT_DOCS.map((doc) => doc.href))
    for (const stage of LIFECYCLE_STAGES) {
      if (stage.docs) expect(pages.has(stage.docs)).toBe(true)
    }
  })

  test("edges join known stages, and every stage is reachable from an entry point", () => {
    const ids = new Set(LIFECYCLE_STAGES.map((stage) => stage.id))
    expect(ids.size).toBe(LIFECYCLE_STAGES.length)
    for (const edge of LIFECYCLE_EDGES) {
      expect(ids.has(edge.from)).toBe(true)
      expect(ids.has(edge.to)).toBe(true)
    }

    const reached = new Set(["native-routes", "fetch"])
    for (let grew = true; grew;) {
      grew = false
      for (const edge of LIFECYCLE_EDGES) {
        if (reached.has(edge.from) && !reached.has(edge.to)) {
          reached.add(edge.to)
          grew = true
        }
      }
    }
    expect([...reached].sort()).toEqual([...ids].sort())
  })

  test("validation runs before middleware, and security headers after the handler", () => {
    const order = LIFECYCLE_STAGES.filter((stage) => stage.path === "main").map((s) => s.id)
    expect(order.indexOf("validate")).toBeLessThan(order.indexOf("middleware"))
    expect(order.indexOf("middleware")).toBeLessThan(order.indexOf("handler"))
    expect(order.indexOf("handler")).toBeLessThan(order.indexOf("finalize"))
    expect(lifecycle.nodes).toHaveLength(LIFECYCLE_STAGES.length)
  })

  test("a stage is found in search by the function that implements it", () => {
    const index = createSearchIndex(lifecycleSearchRecords())
    const [hit] = index.search("runRouteBody")
    expect(hit?.record).toMatchObject({
      kind: "stage",
      href: "/explorer?view=lifecycle&node=validate",
    })
    const ids = new Set(lifecycle.nodes.map((node) => node.id))
    for (const record of lifecycleSearchRecords()) {
      expect(ids.has(new URLSearchParams(record.href.split("?")[1]).get("node")!)).toBe(true)
    }
  })
})

describe("fileSummary", () => {
  test("takes the first sentence of a block, JSDoc or line comment", () => {
    expect(fileSummary("/** Parses cookies. Second sentence. */\nexport {}")).toBe("Parses cookies")
    expect(fileSummary("/**\n * Wraps a handler\n * in a timeout.\n *\n * More.\n */")).toBe(
      "Wraps a handler in a timeout",
    )
    expect(fileSummary("#!/usr/bin/env bun\n// CLI entry point.\n")).toBe("CLI entry point")
    expect(fileSummary("export const x = 1")).toBe("")
  })
})
