# Website languages

The landing page is published in six languages, and so are the docs and lessons, under the
same prefix (`/pt-br/docs`). A translated landing page links to the docs in its own language.

| Language             | Address  | `lang` / `hreflang` |
| -------------------- | -------- | ------------------- |
| English              | `/`      | `en`                |
| Brazilian Portuguese | `/pt-br` | `pt-BR`             |
| European Portuguese  | `/pt`    | `pt-PT`             |
| Simplified Chinese   | `/zh-cn` | `zh-CN`             |
| Russian              | `/ru`    | `ru`                |
| Hindi                | `/hi`    | `hi`                |

English has no prefix, and `/en` does not exist. Nobody is redirected by the language of
their browser: a visitor changes language with the button in the header, or the list at the
foot of the menu on small screens. Every page names the others with `hreflang`, in its
`<head>` and in the sitemap, with English as `x-default`.

## Where things are

- [`apps/website/lib/locales.ts`](../apps/website/lib/locales.ts) is the one list of
  languages: the path segment, the BCP 47 tag, and the name shown in the menu.
- [`apps/website/lib/landing-copy/`](../apps/website/lib/landing-copy/) holds the landing
  page's text, one file per language. `en.ts` is the source; `types.ts` is the shape every
  language has to fill.
- [`apps/website/lib/landing-meta.ts`](../apps/website/lib/landing-meta.ts) builds each
  language's title, description, canonical address and `hreflang` links.
- `apps/website/app/page.tsx` serves English and `apps/website/app/[locale]/page.tsx` serves
  the rest. Both are static.

Each translated page marks its own language on `<main lang>`. The header menu, the brand
assets menu and the docs links around it are shared with the rest of the site.

## Changing a line

Change it in `en.ts`, then in every other file in the same folder. The type check fails if
a language is missing a line, and `apps/website/test/i18n.test.ts` fails if a translation
is empty or uses a placeholder its English line does not have.

Lines with a number in them use placeholders, such as `{value}` and `{count}`. Write them so
the sentence reads correctly for any number: Russian, for one, puts the number after a colon
so no noun has to agree with it.

Code samples, package names and the recorded terminal session are not translated.

## Adding a language

1. Add it to `LOCALES` in `locales.ts`.
2. Add its file to `landing-copy/` and register it in `landing-copy/index.ts`.
3. Open its page at phone and desktop widths. Long words can outgrow the headline, and
   scripts with tall letterforms need the extra line height set for Hindi and Chinese at
   the end of `apps/website/app/landing.css`.

## Review status

The translations were written without review by native speakers. Chinese, Russian and Hindi
in particular should be read by one before they are relied on.
