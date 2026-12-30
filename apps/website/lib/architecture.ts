/**
 * Graph data for the Architecture Explorer, generated from the registry snapshot (packages,
 * their dependencies, files and measured cost) and the CLI's categories. The request lifecycle
 * is the one hand-written part; it lives in `architecture-meta.ts`.
 */
import { CATEGORY_ORDER, categoryOf } from "../../../packages/cli/src/ui/categories"
import {
  LIFECYCLE_EDGES,
  LIFECYCLE_STAGES,
  SOURCE_DIRS,
  STANDALONE_APPS,
} from "./architecture-meta"
import { FLAT_DOCS } from "./docs"
import { loadManifests, type Manifest } from "./manifests"
import { REPO_URL } from "./site"

export interface DetailLink {
  readonly label: string
  readonly href: string
  readonly external?: boolean
}

export interface DetailList {
  readonly label: string
  readonly items: readonly {
    readonly text: string
    readonly note?: string
    readonly node?: string
  }[]
}

export interface ExplorerNode {
  readonly id: string
  readonly label: string
  /** Second line in the node: the import name or the implementing function. */
  readonly sublabel: string
  /** Category or path; filters and colors use it. */
  readonly group: string
  readonly description: string
  readonly facts: readonly { readonly label: string; readonly value: string }[]
  readonly lists: readonly DetailList[]
  readonly links: readonly DetailLink[]
  readonly x: number
  readonly y: number
}

export interface ExplorerEdge {
  readonly id: string
  readonly source: string
  readonly target: string
  readonly label?: string
  /** `implicit` edges (everything depends on core) are hidden until a node is selected. */
  readonly kind: "dependency" | "implicit" | "flow" | "branch"
}

export interface ExplorerView {
  readonly id: "packages" | "lifecycle"
  readonly label: string
  readonly summary: string
  readonly groups: readonly string[]
  /** Text drawn on the canvas above a column of nodes. */
  readonly headings: readonly { readonly text: string; readonly x: number; readonly y: number }[]
  readonly nodes: readonly ExplorerNode[]
  readonly edges: readonly ExplorerEdge[]
}

export const NODE_WIDTH = 190
export const NODE_HEIGHT = 46
const COLUMN_GAP = 56
const ROW_GAP = 14
const HEADING_HEIGHT = 24

function sourceDir(name: string): string {
  return SOURCE_DIRS[name] ?? `packages/${name}`
}

/** The first sentence of a file's leading comment, which every source file starts with. */
export function fileSummary(contents: string): string {
  const block = /^(?:#![^\n]*\n)?\s*\/\*\*?([\s\S]*?)\*\//.exec(contents)
  const text = block?.[1]
    ? block[1].replace(/^\s*\* ?/gm, "")
    : (/^(?:#![^\n]*\n)?\s*\/\/\s?(.*)/.exec(contents)?.[1] ?? "")
  const paragraph =
    text
      .trim()
      .split(/\n\s*\n/)[0]
      ?.replace(/\s+/g, " ") ?? ""
  const sentence = /^.*?[.:](?=\s|$)/.exec(paragraph)?.[0] ?? paragraph
  return sentence.replace(/[.:]$/, "")
}

function isSourceFile(path: string): boolean {
  return /\.tsx?$/.test(path) && !/(__tests__|\.test\.|\.test-d\.|\.check\.)/.test(path)
}

/** Source files grouped by their folder inside the component (`runtime`, `http`, …). */
function moduleLists(component: Manifest): readonly DetailList[] {
  const folders = new Map<string, { text: string; note: string }[]>()
  for (const file of component.files) {
    if (!isSourceFile(file.path)) continue
    const inner = file.path.replace(`${component.name}/`, "")
    const folder = inner.includes("/") ? inner.slice(0, inner.indexOf("/")) : "."
    const list = folders.get(folder) ?? []
    list.push({ text: inner, note: fileSummary(file.contents) })
    folders.set(folder, list)
  }
  return [...folders].map(([folder, items]) => ({
    label: folder === "." ? "Source files" : `${folder}/`,
    items,
  }))
}

/** Categories stack into this many columns, so the graph is closer to the canvas's shape. */
const PACKAGE_COLUMNS = 4

interface PackageLayout {
  readonly nodes: ExplorerNode[]
  readonly headings: ExplorerView["headings"]
}

function packageLayout(components: readonly Manifest[]): PackageLayout {
  const names = new Set(components.map((component) => component.name))
  const documented = new Set(FLAT_DOCS.map((doc) => doc.href))
  const titles = new Map(components.map((c) => [c.name, c.title ?? c.name]))
  const dependents = new Map<string, string[]>()
  for (const component of components) {
    for (const dep of component.registryDeps) {
      dependents.set(dep, [...(dependents.get(dep) ?? []), component.name])
    }
  }

  const categories = CATEGORY_ORDER.map((category) => ({
    category,
    members: components
      .filter((component) => categoryOf(component.name) === category)
      // The most depended-on packages sit at the top of their category.
      .sort(
        (a, b) =>
          (dependents.get(b.name)?.length ?? 0) - (dependents.get(a.name)?.length ?? 0) ||
          a.name.localeCompare(b.name),
      ),
  })).filter(({ members }) => members.length > 0)

  // Categories fill a column in order and move to the next one when it is full. A row is one
  // node; a heading takes a row of its own.
  const rowsOf = (members: readonly Manifest[]) => members.length + 1
  const totalRows = categories.reduce((sum, { members }) => sum + rowsOf(members), 0)
  const columnRows = Math.max(
    Math.ceil(totalRows / PACKAGE_COLUMNS),
    ...categories.map(({ members }) => rowsOf(members)),
  )
  const rowHeight = NODE_HEIGHT + ROW_GAP
  const position = new Map<string, { x: number; y: number }>()
  const headings: { text: string; x: number; y: number }[] = []
  let column = 0
  let row = 0
  for (const { category, members } of categories) {
    if (row > 0 && row + rowsOf(members) > columnRows) {
      column += 1
      row = 0
    }
    const x = column * (NODE_WIDTH + COLUMN_GAP)
    headings.push({ text: category, x, y: row * rowHeight + rowHeight - HEADING_HEIGHT })
    members.forEach((component, index) =>
      position.set(component.name, { x, y: (row + 1 + index) * rowHeight }),
    )
    // A blank row separates one category from the next in the same column.
    row += rowsOf(members) + (row + rowsOf(members) < columnRows ? 0.5 : 0)
  }

  const nodes = categories.flatMap(({ members }) =>
    members.map((component): ExplorerNode => {
      const { name } = component
      const docsHref = `/docs/packages/${name}`
      const sdks = [
        ...Object.keys(component.peerDeps).map((sdk) => ({ text: sdk })),
        ...Object.keys(component.optionalPeerDeps).map((sdk) => ({ text: sdk, note: "optional" })),
      ]
      const usedBy = dependents.get(name) ?? []
      const toItem = (dep: string) => ({
        text: titles.get(dep) ?? dep,
        note: `@bunnyts/${dep}`,
        node: dep,
      })
      const perf = component.perf
      return {
        id: name,
        label: component.title ?? name,
        sublabel: `@bunnyts/${name}`,
        group: categoryOf(name),
        description: component.description,
        facts: [
          { label: "Version", value: component.version },
          {
            label: "Source files",
            value: String(component.files.filter((f) => isSourceFile(f.path)).length),
          },
          ...(perf ? [{ label: "Bundle", value: `${perf.bundle.gzipKb} KB gzip` }] : []),
          ...(perf?.runtime.overheadUs != null
            ? [{ label: "Overhead", value: `${perf.runtime.overheadUs} µs per request` }]
            : []),
        ],
        lists: [
          {
            label: "Depends on",
            items: component.registryDeps.filter((dep) => names.has(dep)).map(toItem),
          },
          { label: "Used by", items: usedBy.map(toItem) },
          { label: "External SDKs", items: sdks },
          {
            label: "Environment",
            items: Object.keys(component.envVars ?? {}).map((key) => ({ text: key })),
          },
          {
            label: "Entry points",
            items: Object.keys(component.subpaths).map((subpath) => ({
              text: `@bunnyts/${name}/${subpath}`,
            })),
          },
          ...moduleLists(component),
        ].filter((list) => list.items.length > 0),
        links: [
          ...(documented.has(docsHref) ? [{ label: "Documentation", href: docsHref }] : []),
          {
            label: "Source",
            href: `${REPO_URL}/tree/main/${sourceDir(name)}`,
            external: true,
          },
        ],
        ...position.get(name)!,
      }
    }),
  )
  return { nodes, headings }
}

function packageEdges(components: readonly Manifest[]): ExplorerEdge[] {
  const names = new Set(components.map((component) => component.name))
  return components.flatMap((component) =>
    component.registryDeps
      .filter((dep) => names.has(dep))
      .map((dep) => ({
        id: `${component.name}->${dep}`,
        source: component.name,
        target: dep,
        kind: dep === "core" ? ("implicit" as const) : ("dependency" as const),
      })),
  )
}

function lifecycleView(): ExplorerView {
  const main = LIFECYCLE_STAGES.filter((stage) => stage.path === "main")
  // Branches sit beside the main-path stage they leave or rejoin.
  const branchRow: Readonly<Record<string, { row: number; side: -1 | 1 }>> = {
    "native-routes": { row: 0, side: -1 },
    "no-route": { row: 2, side: 1 },
    "fast-path": { row: 3, side: -1 },
    error: { row: 7, side: 1 },
  }
  const stepY = NODE_HEIGHT + 34
  const offsetX = NODE_WIDTH + 90

  return {
    id: "lifecycle",
    label: "Request lifecycle",
    summary: "What happens to a request, in the order core runs it.",
    groups: ["Main path", "Branch"],
    headings: [],
    nodes: LIFECYCLE_STAGES.map((stage) => {
      const branch = branchRow[stage.id]
      return {
        id: stage.id,
        label: stage.title,
        sublabel: stage.symbol,
        group: stage.path === "main" ? "Main path" : "Branch",
        description: stage.summary,
        facts: [
          { label: "Implemented by", value: `${stage.symbol}` },
          { label: "File", value: stage.source.replace("packages/core/src/", "") },
        ],
        lists: [],
        links: [
          ...(stage.docs ? [{ label: "Guide", href: stage.docs }] : []),
          { label: "Source", href: `${REPO_URL}/blob/main/${stage.source}`, external: true },
        ],
        x: branch ? branch.side * offsetX : 0,
        y: (branch ? branch.row : main.indexOf(stage)) * stepY,
      }
    }),
    edges: LIFECYCLE_EDGES.map((edge) => ({
      id: `${edge.from}->${edge.to}`,
      source: edge.from,
      target: edge.to,
      label: edge.label,
      kind: edge.label ? ("branch" as const) : ("flow" as const),
    })),
  }
}

export async function getExplorerViews(): Promise<readonly ExplorerView[]> {
  const { components } = await loadManifests()
  const categories = CATEGORY_ORDER.filter((category) =>
    components.some((component) => categoryOf(component.name) === category),
  )
  return [
    {
      id: "packages",
      label: "Packages",
      summary: `${components.length} packages and what each one imports.`,
      groups: categories,
      ...packageLayout(components),
      edges: packageEdges(components),
    },
    lifecycleView(),
  ]
}

export { STANDALONE_APPS }
