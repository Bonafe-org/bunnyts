"use client"

/**
 * The global command palette: full-text search over the content registry, plus the
 * `bunny <command>` grammar from `lib/commands.ts`. Loaded on first open.
 */
import { Command } from "@heroui-pro/react/command"
import { CornerDownLeft, Search, SquareTerminal } from "lucide-react"
import { useRouter } from "next/navigation"
import { type ReactNode, useEffect, useMemo, useState } from "react"
import { useUi } from "@/components/i18n/locale-context"
import { commandSpecs, isCommandInput, parseCommand } from "@/lib/commands"
import type { SearchRecord } from "@/lib/content/search-records"
import { fill, localizedPath } from "@/lib/i18n/paths"
import type { UiCopy } from "@/lib/i18n/ui/types"
import { DEFAULT_LOCALE, type LocaleCode } from "@/lib/locales"
import { createSearchIndex, type SearchHit, type SearchIndex } from "@/lib/search"

interface Loaded {
  readonly index: SearchIndex
  readonly packages: readonly string[]
}

type LoadState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly data: Loaded }
  | { readonly status: "failed" }

function quickLinks(copy: UiCopy) {
  const { quick } = copy.palette
  const { tabs } = copy.header
  return [
    { href: "/docs", label: quick.introduction, hint: tabs.docs },
    { href: "/docs/quick-start", label: quick.quickStart, hint: tabs.docs },
    { href: "/docs/routing", label: quick.routing, hint: copy.nav.groups.Core ?? "Core" },
    { href: "/docs/packages", label: quick.allPackages, hint: tabs.packages },
    { href: "/explorer", label: quick.explorer, hint: tabs.explorer },
    { href: "/learn", label: quick.learn, hint: tabs.learn },
    { href: "/playground", label: quick.playground, hint: quick.runCode },
    { href: "/akasha", label: "Akasha Lab", hint: tabs.akasha },
  ]
}

const cache = new Map<LocaleCode, Promise<Loaded>>()

/** Each language has its own index, at `/search-index.json` under its prefix. */
function loadIndex(locale: LocaleCode): Promise<Loaded> {
  const cached = cache.get(locale)
  if (cached) return cached
  const url = locale === DEFAULT_LOCALE ? "/search-index.json" : `/${locale}/search-index.json`
  const loading = fetch(url)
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
      cache.delete(locale)
      throw error
    })
  cache.set(locale, loading)
  return loading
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
  const { locale, copy, tracks } = useUi()
  const text = copy.palette
  const [input, setInput] = useState("")
  const [state, setState] = useState<LoadState>({ status: "loading" })

  useEffect(() => {
    if (!open) return
    let cancelled = false
    loadIndex(locale).then(
      (data) => !cancelled && setState({ status: "ready", data }),
      () => !cancelled && setState({ status: "failed" }),
    )
    return () => {
      cancelled = true
    }
  }, [open, locale])

  const data = state.status === "ready" ? state.data : undefined
  const commandMode = isCommandInput(input)
  const action = useMemo(
    () => parseCommand(input, { packages: data?.packages ?? [], copy: copy.commands, tracks }),
    [input, data, copy, tracks],
  )
  const hits = useMemo(
    () => (action.type === "search" && data ? data.index.search(action.query, action) : []),
    [action, data],
  )

  const go = (href: string) => {
    onOpenChange(false)
    setInput("")
    router.push(localizedPath(locale, href))
  }

  const idle = input.trim() === ""
  const searching = action.type === "search" && action.query !== ""

  return (
    <Command>
      <Command.Backdrop isOpen={open} onOpenChange={onOpenChange} variant="blur">
        <Command.Container size="lg">
          <Command.Dialog
            aria-label={text.label}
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
                <Command.InputGroup.Input placeholder={text.placeholder} />
                <Command.InputGroup.ClearButton />
              </Command.InputGroup>
            </Command.Header>

            <Command.List
              aria-label={text.results}
              renderEmptyState={() => (
                <p className="p-cmd-empty">
                  {state.status === "failed"
                    ? text.failed
                    : state.status === "loading"
                      ? text.loading
                      : fill(text.nothing, {
                          query: action.type === "search" ? action.query : input.trim(),
                        })}
                </p>
              )}
            >
              {idle ? (
                <Command.Group heading={text.goTo}>
                  {quickLinks(copy).map((link) => (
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
                <Command.Group heading={text.run}>
                  <Command.Item
                    id={`run:${action.href}`}
                    textValue={action.label}
                    onAction={() => go(action.href)}
                  >
                    <Row title={action.label} detail={action.href} tag={text.enter} />
                  </Command.Item>
                </Command.Group>
              ) : null}

              {idle || action.type === "help" ? (
                <Command.Group heading={text.commands}>
                  {(action.type === "help" && action.matching.length > 0
                    ? action.matching
                    : commandSpecs(copy.commands)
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
                <Command.Group heading={commandMode ? text.matches : text.results}>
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
                        tag={`${text.kinds[hit.record.kind]} · ${hit.record.category}`}
                      />
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}
            </Command.List>

            <Command.Footer>
              <span className="p-cmd-hint">
                <CornerDownLeft aria-hidden="true" className="h-3 w-3" /> {text.open}
              </span>
              <span className="p-cmd-hint">↑↓ {text.move}</span>
              <span className="p-cmd-hint">esc {text.close}</span>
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
