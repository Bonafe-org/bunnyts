/** The package catalogue in any language. Card descriptions come from the registry, in English. */
import type { Metadata } from "next"
import { JsonLd } from "@/components/json-ld"
import { ModuleBrowser } from "@/components/module-browser"
import { ModuleCard, PACKAGES_CATALOG } from "@/components/module-grid"
import { languageAlternates } from "@/lib/i18n/alternates"
import { localizedPath } from "@/lib/i18n/paths"
import { uiCopy } from "@/lib/i18n/ui"
import type { LocaleCode } from "@/lib/locales"
import { pageMetadata } from "@/lib/site"
import { docJsonLd } from "@/lib/structured-data"

const PATH = "/docs/packages"

export function packagesMetadata(locale: LocaleCode): Metadata {
  const copy = uiCopy(locale).packagesIndex
  return pageMetadata({
    title: copy.metaTitle,
    description: copy.description,
    path: localizedPath(locale, PATH),
    languages: languageAlternates(PATH),
  })
}

export function PackagesPageView({ locale }: { readonly locale: LocaleCode }) {
  const copy = uiCopy(locale).packagesIndex
  const items = [...PACKAGES_CATALOG]
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((item) => ({
      name: item.name,
      category: item.category,
      card: <ModuleCard {...item} />,
    }))

  return (
    <div className="mx-auto w-full max-w-[74rem] px-6 py-10 sm:px-10 lg:py-12">
      <JsonLd
        data={docJsonLd({
          title: copy.eyebrow,
          description: copy.description,
          path: localizedPath(locale, PATH),
        })}
      />
      <header className="mb-8 max-w-2xl">
        <div className="mb-2.5 font-mono text-[11px] font-medium tracking-[0.1em] text-zinc-400 uppercase">
          {copy.eyebrow}
        </div>
        <h1 className="font-display text-3xl font-medium tracking-[-0.035em] text-white sm:text-4xl">
          {copy.heading}
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-zinc-400">{copy.intro}</p>
      </header>

      <ModuleBrowser items={items} />
    </div>
  )
}
