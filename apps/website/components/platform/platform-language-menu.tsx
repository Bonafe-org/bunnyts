"use client"

/** The language menu in the platform header, on the sections that exist in every language. */
import { usePathname } from "next/navigation"
import { useUi } from "@/components/i18n/locale-context"
import { LanguageMenu } from "@/components/language-menu"
import { localizedPath, splitLocale } from "@/lib/i18n/paths"

export function PlatformLanguageMenu() {
  const { locale, copy } = useUi()
  const { path } = splitLocale(usePathname())
  // The Explorer and the Playground are English only, so there is nothing to switch to.
  if (localizedPath("pt", path) === path) return null
  return (
    <LanguageMenu
      locale={locale}
      label={copy.header.language}
      hrefFor={(code) => localizedPath(code, path)}
    />
  )
}
