/** The Akasha Lab in any language; the English and the localized routes render this. */
import type { Metadata } from "next"
import Link from "next/link"
import { Lab } from "@/components/akasha/lab"
import { JsonLd } from "@/components/json-ld"
import { labCopy } from "@/lib/akasha/copy"
import { getLabData } from "@/lib/akasha/lab"
import { languageAlternates } from "@/lib/i18n/alternates"
import { fill, localizedPath } from "@/lib/i18n/paths"
import { type LocaleCode, localeOf } from "@/lib/locales"
import { pageMetadata } from "@/lib/site"
import { docJsonLd } from "@/lib/structured-data"

export function akashaMetadata(locale: LocaleCode): Metadata {
  const { title, description } = labCopy(locale)
  return pageMetadata({
    title,
    description,
    path: localizedPath(locale, "/akasha"),
    languages: languageAlternates("/akasha"),
  })
}

export async function AkashaPageView({ locale }: { readonly locale: LocaleCode }) {
  const copy = labCopy(locale)
  const data = await getLabData()
  const { tag } = localeOf(locale)
  const { environment } = data
  // The recording's date is a day, not a moment: without UTC it could move by one.
  const date = new Intl.DateTimeFormat(tag, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(data.recordedAt),
  )
  return (
    <div className="akasha-lab">
      <JsonLd
        data={docJsonLd({
          title: copy.title,
          description: copy.description,
          path: localizedPath(locale, "/akasha"),
        })}
      />
      <header className="ak-hero">
        <h1>{copy.title}</h1>
        <p className="ak-tagline">{copy.tagline}</p>
        <p>{copy.intro}</p>
        <p className="ak-note">
          {fill(copy.recorded, {
            date,
            cpu: environment.cpuModel.replaceAll(/\((?:R|TM)\)/g, ""),
            platform: environment.platform,
            bun: environment.bun,
          })}{" "}
          <Link href={localizedPath(locale, "/docs/akasha")}>{copy.readDocs}</Link>
        </p>
      </header>
      <Lab data={data} copy={copy} tag={tag} />
      <section className="ak-section">
        <h2>{copy.warren.title}</h2>
        <p>{copy.warren.text}</p>
        <ol className="ak-warren">
          {copy.warren.steps.map(({ title, text }) => (
            <li key={title}>
              <code>{title}</code>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <p className="ak-note">
          {copy.warren.illustrative}{" "}
          <Link href={localizedPath(locale, "/docs/akasha/warren")}>{copy.warren.link}</Link>
        </p>
      </section>
    </div>
  )
}
