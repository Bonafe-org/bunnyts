import { ArrowLeft, ArrowRight } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { PackageSetupCard } from "@/components/audience-blocks"
import { DocActions } from "@/components/doc-actions"
import { DocsToc, DocsTocDisclosure } from "@/components/docs-toc"
import { JsonLd } from "@/components/json-ld"
import { PackagePerfPopover } from "@/components/package-perf-popover"
import { compileDoc, FLAT_DOCS } from "@/lib/docs"
import { docMarkdownHref } from "@/lib/docs-raw"
import { getOfficialIntegration } from "@/lib/integrations"
import { getPackagePerf, PACKAGE_PERF_META } from "@/lib/package-perf"
import { pageMetadata } from "@/lib/site"
import { docJsonLd } from "@/lib/structured-data"

interface PageProps {
  readonly params: Promise<{ readonly slug?: string[] }>
}

export const dynamic = "force-static"
export const dynamicParams = false

export function generateStaticParams() {
  return FLAT_DOCS.map((doc) => ({
    slug: doc.slug === "" ? [] : doc.slug.split("/"),
  }))
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const doc = await compileDoc(slug)
  if (!doc) return { title: "Docs" }
  const pkgName = doc.slug.startsWith("packages/") ? doc.slug.slice("packages/".length) : null
  const integration = pkgName ? getOfficialIntegration(pkgName) : undefined
  return pageMetadata({
    title: doc.frontmatter.seoTitle,
    description: doc.frontmatter.description,
    path: doc.href,
    markdownPath: docMarkdownHref(doc.slug),
    ...(integration && {
      ogImage: {
        url: `/og/${integration.slug}`,
        alt: `BunnyTS × ${integration.name} — ${integration.tagline}`,
      },
    }),
  })
}

export default async function DocPage({ params }: PageProps) {
  const { slug } = await params
  const doc = await compileDoc(slug)
  if (!doc) notFound()

  const pkgName = doc.slug.startsWith("packages/") ? doc.slug.slice("packages/".length) : null
  const pkgPerf = pkgName ? getPackagePerf(pkgName) : null
  const mdHref = docMarkdownHref(doc.slug)

  return (
    <div className="mx-auto flex w-full max-w-[74rem] items-start justify-center gap-12 px-6 py-10 sm:px-10 lg:py-12">
      <JsonLd
        data={docJsonLd({
          title: doc.frontmatter.title,
          description: doc.frontmatter.description,
          path: doc.href,
        })}
      />
      <article className="min-w-0 w-full max-w-3xl pb-20">
        <header className="mb-8 border-b border-white/6 pb-6">
          <nav aria-label="Breadcrumb" className="p-breadcrumb">
            <ol>
              <li>
                <Link href={doc.section === "packages" ? "/docs/packages" : "/docs"}>
                  {doc.section === "packages" ? "Packages" : "Docs"}
                </Link>
              </li>
              <li>{doc.group}</li>
              <li aria-current="page">{doc.frontmatter.title}</li>
            </ol>
          </nav>
          <h1 className="font-display text-3xl font-medium tracking-[-0.035em] text-white sm:text-4xl">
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
            <p className="mt-3 text-[15px] leading-relaxed text-zinc-400">
              {doc.frontmatter.description}
            </p>
          ) : null}
          <DocActions mdHref={mdHref} />
        </header>

        <DocsTocDisclosure headings={doc.toc} />

        {pkgName ? (
          <PackageSetupCard
            pkgName={pkgName}
            title={doc.frontmatter.title}
            description={doc.frontmatter.description}
          />
        ) : null}

        <div className="docs-prose">{doc.content}</div>

        {doc.related.length > 0 ? (
          <nav aria-label="Related pages" className="p-related">
            <div className="p-nav-heading !px-0">Related</div>
            <ul>
              {doc.related.map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>{item.title}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <nav
          aria-label="Pagination"
          className="mt-14 grid grid-cols-1 gap-3 border-t border-white/6 pt-8 sm:grid-cols-2"
        >
          {doc.prev ? (
            <Link
              href={doc.prev.href}
              className="group flex flex-col gap-1 border border-white/6 bg-bg-deep px-4 py-3.5 transition-colors hover:border-white/15 hover:bg-surface p-pager"
            >
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tracking-[0.06em] text-zinc-500 uppercase">
                <ArrowLeft className="h-3 w-3 transition-transform group-hover:-translate-x-0.5" />
                Previous
              </span>
              <span className="text-sm font-medium text-white">{doc.prev.title}</span>
            </Link>
          ) : (
            <div />
          )}

          {doc.next ? (
            <Link
              href={doc.next.href}
              className="group flex flex-col items-end gap-1 border border-white/6 bg-bg-deep px-4 py-3.5 text-right transition-colors hover:border-white/15 hover:bg-surface p-pager"
            >
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tracking-[0.06em] text-zinc-500 uppercase">
                Next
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
