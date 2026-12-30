/** Says when a page is shown in English for lack of a translation, or when its translation is behind. */
import Link from "next/link"
import type { TranslationState } from "@/lib/i18n/content"
import type { UiCopy } from "@/lib/i18n/ui/types"

export function TranslationNotice({
  state,
  englishHref,
  copy,
}: {
  readonly state: TranslationState
  /** The English page's path. */
  readonly englishHref: string
  readonly copy: UiCopy["doc"]
}) {
  if (state === "original" || state === "translated") return null
  return (
    <p className="p-translation-note" role="note">
      <span>{state === "missing" ? copy.notTranslated : copy.behind}</span>
      {state === "behind" ? (
        <Link href={englishHref} hrefLang="en">
          {copy.readEnglish}
        </Link>
      ) : null}
    </p>
  )
}
