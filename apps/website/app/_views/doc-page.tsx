/** A docs page in any language; the English and the localized routes both render this. */
import { ArrowLeft, ArrowRight } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { PackageSetupCard } from "@/components/audience-blocks"
import { DocActions } from "@/components/doc-actions"
import { DocsToc, DocsTocDisclosure } from "@/components/docs-toc"
import { TranslationNotice } from "@/components/i18n/translation-notice"
import { JsonLd } from "@/components/json-ld"
import { PackagePerfPopover } from "@/components/package-perf-popover"
import { compileDoc, FLAT_DOCS } from "@/lib/docs"
import { docMarkdownHref } from "@/lib/docs-raw"
import { languageAlternates } from "@/lib/i18n/alternates"
import { localizedPath } from "@/lib/i18n/paths"
import { uiCopy } from "@/lib/i18n/ui"
import { getOfficialIntegration } from "@/lib/integrations"
import { type LocaleCode, localeOf } from "@/lib/locales"
import { getPackagePerf, PACKAGE_PERF_META } from "@/lib/package-perf"
import { pageMetadata } from "@/lib/site"
import { docJsonLd } from "@/lib/structured-data"

export function docStaticParams() {
  return FLAT_DOCS.map((doc) => ({
    slug: doc.slug === "" ? [] : doc.slug.split("/"),
  }))
}

export async function docMetadata(
  slug: readonly string[] | undefined,
  locale: LocaleCode,
): Promise<Metadata> {
  const doc = await compileDoc(slug, locale)
  if (!doc) return { title: uiCopy(locale).nav.docs }
  const pkgName = doc.slug.startsWith("packages/") ? doc.slug.slice("packages/".length) : null
  const integration = pkgName ? getOfficialIntegration(pkgName) : undefined
  return pageMetadata({
    title: doc.frontmatter.seoTitle,
    description: doc.frontmatter.description,
    path: localizedPath(locale, doc.href),
    markdownPath: localizedPath(locale, docMarkdownHref(doc.slug)),
    languages: languageAlternates(doc.href),
    ...(integration && {
      ogImage: {
        url: `/og/${integration.slug}`,
        alt: `BunnyTS × ${integration.name} — ${integration.tagline}`,
      },
    }),
  })
}

export async function DocPageView({
  slug,
  locale,
}: {
  readonly slug: readonly string[] | undefined
  readonly locale: LocaleCode
}) {
  const doc = await compileDoc(slug, locale)
  if (!doc) notFound()

  const copy = uiCopy(locale)
  const to = (path: string) => localizedPath(locale, path)
  const pkgName = doc.slug.startsWith("packages/") ? doc.slug.slice("packages/".length) : null
  const pkgPerf = pkgName ? getPackagePerf(pkgName) : null
  const mdHref = to(docMarkdownHref(doc.slug))
  // A page shown in English inside a translated site says so to assistive technology.
  const contentLang = doc.translation === "missing" ? "en" : localeOf(locale).tag

  return (
    <div className="mx-auto flex w-full max-w-[74rem] items-start justify-center gap-12 px-6 py-10 sm:px-10 lg:py-12">
      <JsonLd
        data={docJsonLd({
          title: doc.frontmatter.title,
          description: doc.frontmatter.description,
          path: to(doc.href),
        })}
      />
      <article className="min-w-0 w-full max-w-3xl pb-20">
        <header className="mb-8 border-b border-white/6 pb-6">
          <nav aria-label={copy.doc.breadcrumb} className="p-breadcrumb">
            <ol>
              <li>
                <Link href={to(doc.section === "packages" ? "/docs/packages" : "/docs")}>
                  {doc.section === "packages" ? copy.nav.packages : copy.nav.docs}
                </Link>
              </li>
              <li>{doc.group}</li>
              <li aria-current="page">{doc.frontmatter.title}</li>
            </ol>
          </nav>
          <h1
            lang={contentLang}
            className="font-display text-3xl font-medium tracking-[-0.035em] text-white sm:text-4xl"
          >
            {doc.frontmatter.title}
          </h1>
          {doc.packageId || pkgPerf ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              {doc.packageId ? (
                <code className="font-mono text-[13px] text-zinc-500">{doc.packageId}</code>
              ) : null}
              {pkgPerf ? <PackagePerfPopover perf={pkgPerf} meta={PACKAGE_PERF_META} /> : null}
            </div>
          ) : null}
          {doc.frontmatter.description ? (
            <p lang={contentLang} className="mt-3 text-[15px] leading-relaxed text-zinc-400">
              {doc.frontmatter.description}
            </p>
          ) : null}
          <DocActions mdHref={mdHref} />
        </header>

        <TranslationNotice state={doc.translation} englishHref={doc.href} copy={copy.doc} />

        <DocsTocDisclosure headings={doc.toc} />

        {pkgName ? (
          <PackageSetupCard
            pkgName={pkgName}
            title={doc.frontmatter.title}
            description={doc.frontmatter.description}
          />
        ) : null}

        <div className="docs-prose" lang={contentLang}>
          {doc.content}
        </div>

        {doc.related.length > 0 ? (
          <nav aria-label={copy.doc.relatedLabel} className="p-related">
            <div className="p-nav-heading !px-0">{copy.doc.related}</div>
            <ul>
              {doc.related.map((item) => (
                <li key={item.href}>
                  <Link href={to(item.href)}>{item.title}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <nav
          aria-label={copy.doc.pagination}
          className="mt-14 grid grid-cols-1 gap-3 border-t border-white/6 pt-8 sm:grid-cols-2"
        >
          {doc.prev ? (
            <Link
              href={to(doc.prev.href)}
              className="group flex flex-col gap-1 border border-white/6 bg-bg-deep px-4 py-3.5 transition-colors hover:border-white/15 hover:bg-surface p-pager"
            >
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tracking-[0.06em] text-zinc-500 uppercase">
                <ArrowLeft className="h-3 w-3 transition-transform group-hover:-translate-x-0.5" />
                {copy.doc.previous}
              </span>
              <span className="text-sm font-medium text-white">{doc.prev.title}</span>
            </Link>
          ) : (
            <div />
          )}

          {doc.next ? (
            <Link
              href={to(doc.next.href)}
              className="group flex flex-col items-end gap-1 border border-white/6 bg-bg-deep px-4 py-3.5 text-right transition-colors hover:border-white/15 hover:bg-surface p-pager"
            >
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tracking-[0.06em] text-zinc-500 uppercase">
                {copy.doc.next}
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
              </span>
              <span className="text-sm font-medium text-white">{doc.next.title}</span>
            </Link>
          ) : null}
        </nav>
      </article>

      <DocsToc headings={doc.toc} />
    </div>
  )
}
