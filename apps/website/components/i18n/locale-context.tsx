"use client"

/** The page's language for client components: its code, its interface strings, and localized links. */
import { createContext, type ReactNode, useContext, useMemo } from "react"
import { localizedPath } from "@/lib/i18n/paths"
import { en } from "@/lib/i18n/ui/en"
import type { UiCopy } from "@/lib/i18n/ui/types"
import { TRACKS, type Track } from "@/lib/learn/curriculum"
import { DEFAULT_LOCALE, type LocaleCode } from "@/lib/locales"

interface LocaleValue {
  readonly locale: LocaleCode
  readonly copy: UiCopy
  /** The Learn curriculum with its words in this language. */
  readonly tracks: readonly Track[]
  /** A site path in this page's language. */
  readonly href: (path: string) => string
}

// English is the default, so pages outside a translated layout need no provider and the
// other languages' strings are sent only to the pages that show them.
const LocaleContext = createContext<LocaleValue>({
  locale: DEFAULT_LOCALE,
  copy: en,
  tracks: TRACKS,
  href: (path) => path,
})

export function LocaleProvider({
  locale,
  copy,
  tracks,
  children,
}: {
  readonly locale: LocaleCode
  readonly copy: UiCopy
  readonly tracks: readonly Track[]
  readonly children: ReactNode
}) {
  const value = useMemo(
    () => ({ locale, copy, tracks, href: (path: string) => localizedPath(locale, path) }),
    [locale, copy, tracks],
  )
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}

export function useUi(): LocaleValue {
  return useContext(LocaleContext)
}
