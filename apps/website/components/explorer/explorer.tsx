"use client"

/**
 * The Architecture Explorer: a node list, the graph, and a detail panel over the views from
 * `lib/architecture.ts`. The list and panel work without the canvas, which loads separately.
 */
import { RotateCcw, Search, X } from "lucide-react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import type { ExplorerNode, ExplorerView } from "@/lib/architecture"

const GraphCanvas = dynamic(() => import("./graph-canvas"), {
  ssr: false,
  loading: () => <p className="x-canvas-loading">Loading the graph…</p>,
})

export interface StandaloneApp {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly href: string
}

interface Selection {
  readonly viewId: ExplorerView["id"]
  readonly nodeId: string | null
}

function readSelection(views: readonly ExplorerView[], params: URLSearchParams): Selection {
  const view = views.find((candidate) => candidate.id === params.get("view")) ?? views[0]!
  const node = view.nodes.find((candidate) => candidate.id === params.get("node"))
  return { viewId: view.id, nodeId: node?.id ?? null }
}

function writeSelection({ viewId, nodeId }: Selection, defaultView: string): void {
  const params = new URLSearchParams()
  if (viewId !== defaultView) params.set("view", viewId)
  if (nodeId) params.set("node", nodeId)
  const query = params.toString()
  window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`)
}

/**
 * Reports the address's query whenever it changes, including when the command palette opens
 * another node while the explorer is already on screen. It is its own component so that only
 * this, not the whole explorer, waits for the address on a statically rendered page.
 */
function AddressSync({ onChange }: { readonly onChange: (params: URLSearchParams) => void }) {
  const params = useSearchParams()
  useEffect(() => onChange(new URLSearchParams(params)), [params, onChange])
  return null
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setMatches(media.matches)
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [query])
  return matches
}

/** Summaries come from source comments, which mark code with backticks. */
function Prose({ text }: { readonly text: string }) {
  return text
    .split("`")
    .map((part, index) => (index % 2 === 1 ? <code key={index}>{part}</code> : part))
}

function Detail({
  node,
  onSelect,
  onClose,
}: {
  readonly node: ExplorerNode
  readonly onSelect: (id: string) => void
  readonly onClose: () => void
}) {
  return (
    <article className="x-detail" aria-labelledby="x-detail-title">
      <header>
        <div className="p-nav-heading !px-0">{node.group}</div>
        <button
          type="button"
          className="x-icon-button"
          aria-label="Clear selection"
          onClick={onClose}
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </header>
      <h2 id="x-detail-title">{node.label}</h2>
      <code className="x-detail-id">{node.sublabel}</code>
      <p className="x-detail-description">
        <Prose text={node.description} />
      </p>

      <div className="x-detail-links">
        {node.links.map((link) =>
          link.external ? (
            <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className="p-chip">
              {link.label} ↗
            </a>
          ) : (
            <Link key={link.href} href={link.href} className="p-chip">
              {link.label}
            </Link>
          ),
        )}
      </div>

      <dl className="x-facts">
        {node.facts.map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>

      {node.lists.map((list) => (
        <section key={list.label}>
          <h3 className="p-nav-heading !px-0">
            {list.label} <span className="x-count">{list.items.length}</span>
          </h3>
          <ul className="x-list">
            {list.items.map((item) => (
              <li key={item.text}>
                {item.node ? (
                  <button type="button" onClick={() => onSelect(item.node!)}>
                    {item.text}
                  </button>
                ) : (
                  <span className="x-list-text">{item.text}</span>
                )}
                {item.note ? (
                  <span className="x-list-note">
                    <Prose text={item.note} />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  )
}

export function Explorer({
  views,
  standalone,
}: {
  readonly views: readonly ExplorerView[]
  readonly standalone: readonly StandaloneApp[]
}) {
  const defaultView = views[0]!.id
  const [selection, setSelection] = useState<Selection>({ viewId: defaultView, nodeId: null })
  const [query, setQuery] = useState("")
  const [group, setGroup] = useState<string | null>(null)
  const [showImplicit, setShowImplicit] = useState(false)
  const [fitCount, setFitCount] = useState(0)
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)")

  const followAddress = useCallback(
    (params: URLSearchParams) => setSelection(readSelection(views, params)),
    [views],
  )

  const view = views.find((candidate) => candidate.id === selection.viewId) ?? views[0]!
  const selected = view.nodes.find((node) => node.id === selection.nodeId) ?? null

  const update = useCallback(
    (next: Selection) => {
      setSelection(next)
      writeSelection(next, defaultView)
    },
    [defaultView],
  )
  const select = useCallback(
    (nodeId: string | null) => update({ viewId: view.id, nodeId }),
    [update, view.id],
  )

  const needle = query.trim().toLowerCase()
  const matching = useMemo(
    () =>
      view.nodes.filter(
        (node) =>
          (group === null || node.group === group) &&
          (needle === "" ||
            node.label.toLowerCase().includes(needle) ||
            node.sublabel.toLowerCase().includes(needle) ||
            node.description.toLowerCase().includes(needle)),
      ),
    [view, group, needle],
  )
  const emphasized = useMemo(
    () => (group === null && needle === "" ? null : new Set(matching.map((node) => node.id))),
    [matching, group, needle],
  )

  const reset = () => {
    setQuery("")
    setGroup(null)
    setShowImplicit(false)
    setFitCount((count) => count + 1)
    update({ viewId: view.id, nodeId: null })
  }

  return (
    <div className="x-shell">
      <Suspense>
        <AddressSync onChange={followAddress} />
      </Suspense>
      <div className="x-rail">
        <label className="p-filter">
          <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span className="sr-only">Search nodes</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={view.id === "packages" ? "Search packages" : "Search stages"}
            autoComplete="off"
            spellCheck={false}
          />
        </label>

        <div className="x-groups" role="group" aria-label="Filter by category">
          {view.groups.map((name) => (
            <button
              key={name}
              type="button"
              className="p-chip"
              aria-pressed={group === name}
              onClick={() => setGroup(group === name ? null : name)}
            >
              {name}
            </button>
          ))}
        </div>

        <nav aria-label={`${view.label} nodes`} className="x-node-list">
          {view.groups.map((name) => {
            const nodes = matching.filter((node) => node.group === name)
            if (nodes.length === 0) return null
            return (
              <div key={name}>
                <div className="p-nav-heading">{name}</div>
                <ul className="space-y-px">
                  {nodes.map((node) => (
                    <li key={node.id}>
                      <button
                        type="button"
                        className="p-nav-link w-full text-left"
                        aria-current={node.id === selected?.id ? "page" : undefined}
                        onClick={(event) => {
                          select(node.id)
                          // Stacked layouts put the list under the graph: bring the result into view.
                          const shell = event.currentTarget.closest(".x-shell")
                          if (shell && getComputedStyle(shell).display !== "grid") {
                            shell.scrollIntoView({ block: "start" })
                          }
                        }}
                      >
                        <span className="truncate">{node.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
          {matching.length === 0 ? <p className="p-nav-empty">Nothing matches.</p> : null}
        </nav>
      </div>

      <div className="x-canvas">
        <div className="x-toolbar">
          <div className="p-segment" role="group" aria-label="View">
            {views.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                className="p-segment-item"
                aria-current={candidate.id === view.id ? "true" : undefined}
                onClick={() => {
                  setGroup(null)
                  setQuery("")
                  update({ viewId: candidate.id, nodeId: null })
                }}
              >
                {candidate.label}
              </button>
            ))}
          </div>
          <p>{view.summary}</p>
          {view.id === "packages" ? (
            <label className="x-toggle">
              <input
                type="checkbox"
                checked={showImplicit}
                onChange={(event) => setShowImplicit(event.target.checked)}
              />
              Show edges to core
            </label>
          ) : null}
          <button type="button" className="p-chip x-reset" onClick={reset}>
            <RotateCcw aria-hidden="true" className="h-3 w-3" /> Reset
          </button>
        </div>
        <GraphCanvas
          nodes={view.nodes}
          edges={view.edges}
          headings={view.headings}
          direction={view.id === "lifecycle" ? "vertical" : "horizontal"}
          selectedId={selected?.id ?? null}
          emphasized={emphasized}
          showImplicit={showImplicit}
          fitKey={`${view.id}:${fitCount}`}
          reducedMotion={reducedMotion}
          onSelect={select}
        />
      </div>

      <aside className="x-panel" aria-label="Details" aria-live="polite">
        {selected ? (
          <Detail node={selected} onSelect={select} onClose={() => select(null)} />
        ) : (
          <div className="x-detail">
            <div className="p-nav-heading !px-0">{view.label}</div>
            <p className="x-detail-description">
              {view.id === "packages"
                ? "Every node is a package in the registry, and every edge is an import found in its source. Almost everything imports core, so those edges stay hidden until you select a package or switch them on."
                : "Each node is a stage of a request, named after the function in core that implements it. Solid edges are the main path; labelled edges are the branches a request can take."}
            </p>
            <p className="x-detail-description">
              Select a node in the graph or the list to see what it does, what it depends on, and
              where its source and documentation are.
            </p>
            {view.id === "packages" && standalone.length > 0 ? (
              <section>
                <h3 className="p-nav-heading !px-0">Also in the repository</h3>
                <ul className="x-list">
                  {standalone.map((app) => (
                    <li key={app.id}>
                      <a href={app.href} target="_blank" rel="noreferrer">
                        {app.title} ↗
                      </a>
                      <span className="x-list-note">{app.summary}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        )}
      </aside>
    </div>
  )
}
