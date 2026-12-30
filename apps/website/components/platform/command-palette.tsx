"use client"

/**
 * The global command palette: full-text search over the content registry, plus the
 * `bunny <command>` grammar from `lib/commands.ts`. Loaded on first open.
 */
import { Command } from "@heroui-pro/react/command"
import { CornerDownLeft, Search, SquareTerminal } from "lucide-react"
import { useRouter } from "next/navigation"
import { type ReactNode, useEffect, useMemo, useState } from "react"
import { COMMANDS, isCommandInput, parseCommand } from "@/lib/commands"
import type { SearchRecord } from "@/lib/content/search-records"
import { createSearchIndex, type SearchHit, type SearchIndex } from "@/lib/search"

interface Loaded {
  readonly index: SearchIndex
  readonly packages: readonly string[]
}

type LoadState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly data: Loaded }
  | { readonly status: "failed" }

const QUICK_LINKS = [
  { href: "/docs", label: "Introduction", hint: "Docs" },
  { href: "/docs/quick-start", label: "Quick Start", hint: "Docs" },
  { href: "/docs/routing", label: "Routing", hint: "Core" },
  { href: "/docs/packages", label: "All packages", hint: "Packages" },
  { href: "/explorer", label: "Architecture Explorer", hint: "Explorer" },
  { href: "/learn", label: "Learning Center", hint: "Learn" },
  { href: "/playground", label: "Playground", hint: "Run code" },
] as const

const KIND_LABEL = {
  doc: "Guide",
  package: "Package",
  stage: "Explorer",
  lesson: "Lesson",
} as const

let cache: Promise<Loaded> | undefined

function loadIndex(): Promise<Loaded> {
  cache ??= fetch("/search-index.json")
    .then((res) => {
      if (!res.ok) throw new Error(`search index answered ${res.status}`)
      return res.json() as Promise<readonly SearchRecord[]>
    })
    .then((records) => ({
      index: createSearchIndex(records),
      packages: records
        .filter((record) => record.kind === "package" && !record.heading)
        .map((record) => record.href.replace("/docs/packages/", "")),
    }))
    .catch((error: unknown) => {
      // Let the next open try again instead of caching the failure.
      cache = undefined
      throw error
    })
  return cache
}

function Row({
  title,
  detail,
  tag,
}: {
  readonly title: ReactNode
  readonly detail?: ReactNode
  readonly tag?: string
}) {
  return (
    <span className="p-cmd-row">
      <span className="p-cmd-row-main">
        <span className="p-cmd-row-title">{title}</span>
        {detail ? <span className="p-cmd-row-detail">{detail}</span> : null}
      </span>
      {tag ? <span className="p-cmd-row-tag">{tag}</span> : null}
    </span>
  )
}

function hitTitle(hit: SearchHit): ReactNode {
  const { title, heading } = hit.record
  return heading ? (
    <>
      {title} <span className="p-cmd-row-sep">›</span> {heading}
    </>
  ) : (
    title
  )
}

export default function CommandPalette({
  open,
  onOpenChange,
}: {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [input, setInput] = useState("")
  const [state, setState] = useState<LoadState>({ status: "loading" })

  useEffect(() => {
    if (!open) return
    let cancelled = false
    loadIndex().then(
      (data) => !cancelled && setState({ status: "ready", data }),
      () => !cancelled && setState({ status: "failed" }),
    )
    return () => {
      cancelled = true
    }
  }, [open])

  const data = state.status === "ready" ? state.data : undefined
  const commandMode = isCommandInput(input)
  const action = useMemo(
    () => parseCommand(input, { packages: data?.packages ?? [] }),
    [input, data],
  )
  const hits = useMemo(
    () => (action.type === "search" && data ? data.index.search(action.query, action) : []),
    [action, data],
  )

  const go = (href: string) => {
    onOpenChange(false)
    setInput("")
    router.push(href)
  }

  const idle = input.trim() === ""
  const searching = action.type === "search" && action.query !== ""

  return (
    <Command>
      <Command.Backdrop isOpen={open} onOpenChange={onOpenChange} variant="blur">
        <Command.Container size="lg">
          <Command.Dialog
            aria-label="Search BunnyTS"
            inputValue={input}
            onInputChange={setInput}
            // Results are already ranked by the index; the dialog must not filter them again.
            filter={() => true}
          >
            <Command.Header>
              <Command.InputGroup>
                <Command.InputGroup.Prefix>
                  {commandMode ? (
                    <SquareTerminal aria-hidden="true" className="h-4 w-4" />
                  ) : (
                    <Search aria-hidden="true" className="h-4 w-4" />
                  )}
                </Command.InputGroup.Prefix>
                <Command.InputGroup.Input placeholder="Search the docs, or type bunny for commands" />
                <Command.InputGroup.ClearButton />
              </Command.InputGroup>
            </Command.Header>

            <Command.List
              aria-label="Results"
              renderEmptyState={() => (
                <p className="p-cmd-empty">
                  {state.status === "failed"
                    ? "Search could not be loaded. Check your connection and try again."
                    : state.status === "loading"
                      ? "Loading the index…"
                      : `Nothing matches “${action.type === "search" ? action.query : input.trim()}”.`}
                </p>
              )}
            >
              {idle ? (
                <Command.Group heading="Go to">
                  {QUICK_LINKS.map((link) => (
                    <Command.Item
                      key={link.href}
                      id={link.href}
                      textValue={link.label}
                      onAction={() => go(link.href)}
                    >
                      <Row title={link.label} tag={link.hint} />
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}

              {action.type === "navigate" ? (
                <Command.Group heading="Run">
                  <Command.Item
                    id={`run:${action.href}`}
                    textValue={action.label}
                    onAction={() => go(action.href)}
                  >
                    <Row title={action.label} detail={action.href} tag="Enter" />
                  </Command.Item>
                </Command.Group>
              ) : null}

              {idle || action.type === "help" ? (
                <Command.Group heading="Commands">
                  {(action.type === "help" && action.matching.length > 0
                    ? action.matching
                    : COMMANDS
                  ).map((spec) => (
                    <Command.Item
                      key={spec.name}
                      id={`command:${spec.name}`}
                      textValue={spec.usage}
                      onAction={() => setInput(`bunny ${spec.name} `)}
                    >
                      <Row title={<code>{spec.usage}</code>} detail={spec.summary} />
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}

              {searching && hits.length > 0 ? (
                <Command.Group heading={commandMode ? "Matches" : "Results"}>
                  {hits.map((hit) => (
                    <Command.Item
                      key={hit.record.id}
                      id={hit.record.id}
                      textValue={`${hit.record.title} ${hit.record.heading ?? ""}`}
                      onAction={() => go(hit.record.href)}
                    >
                      <Row
                        title={hitTitle(hit)}
                        detail={hit.snippet}
                        tag={`${KIND_LABEL[hit.record.kind]} · ${hit.record.category}`}
                      />
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}
            </Command.List>

            <Command.Footer>
              <span className="p-cmd-hint">
                <CornerDownLeft aria-hidden="true" className="h-3 w-3" /> open
              </span>
              <span className="p-cmd-hint">↑↓ move</span>
              <span className="p-cmd-hint">esc close</span>
              <span className="p-cmd-hint ml-auto">
                <code>bunny docs routes</code>
              </span>
            </Command.Footer>
          </Command.Dialog>
        </Command.Container>
      </Command.Backdrop>
    </Command>
  )
}
