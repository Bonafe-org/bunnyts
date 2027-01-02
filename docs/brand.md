# BunnyTS brand

The identity is built from one idea: everything is drawn on a grid. The terminal
banner, the site hero, the favicon, and the social cards use the same block
letterforms and the same two colors, white and one vivid red, so the project looks the same in a shell as
it does in a browser.

## Name

- **BunnyTS** in prose. Never "Bunny TS", "Bunnyts", or "Bunny.ts".
- `bunny` for the CLI binary, `@bunnyts/*` for packages, `Bunny` for the class.
- `BUNNYTS` in capitals only inside the wordmark.

## Wordmark

Block capitals on a grid of 10×18 cells, five rows tall. `BUNNY` is set in white
and `TS` in red. There is no font: the letters are a grid in
[`apps/website/components/hero-mark.ts`](../apps/website/components/hero-mark.ts),
and the CLI prints the same grid in
[`packages/cli/src/banner.ts`](../packages/cli/src/banner.ts). Change a letter in
both places.

## Mark

A rabbit head in profile on a 100×100 grid: two ears of unequal height, a head
that runs forward past them, and a square eye. The head is one path
(`ICON_PATH`) and reads at 16px. In color the rabbit is white and the eye
(`ICON_EYE_PATH`) is red; in one color the eye is a cut-out. Use the mark alone
wherever the wordmark does not fit.

## Color

| Token        | Value     | Use                                                   |
| ------------ | --------- | ----------------------------------------------------- |
| `bg`         | `#000000` | The page. Deep black, not a dark gray                 |
| `ink`        | `#0b0b0c` | The favicon tile and social cards                     |
| `charcoal`   | `#16161a` | Secondary surfaces: panels, code, raised chrome       |
| `fg`         | `#ffffff` | The name, the rabbit, primary text on dark            |
| `blood`      | `#ff1a2b` | The accent: `TS`, the eye, selection, the active item |
| `blood-deep` | `#b80f1c` | The accent on light surfaces, and pressed states      |

Colors are flat. No gradients, glows, or metallic effects on brand elements.
Red is an accent, not a fill: one red thing per view is the target, and body
text is never red. Raw `blood` on paper is too bright to read, which is why the
light theme swaps it for `blood-deep`.

Code is the exception. Syntax highlighting on the website uses GitHub's default
colors (`github-dark-default` and `github-light-default`) everywhere code is
shown: docs, lessons, and the playground editor. Code keeps the page's own
surface behind it.

The Akasha Lab (`/akasha`) is the other exception. Akasha is a product of its own, and its lab
uses violet where the site uses red: `#a78bfa` on dark and `#6d28d9` on light, flat like
everything else. It is set on `.akasha-lab` in
[`apps/website/app/akasha.css`](../apps/website/app/akasha.css) and stays inside it: the
header, the docs about Akasha, and every other page keep the red.

In the terminal: exact colors at 24-bit, `231`/`197` at 256 colors, bold white
and bold red at 16 colors, and plain text under `NO_COLOR`.

## Type

- **JetBrains Mono** for code, commands, labels, and metadata.
- **Geist** for display headings, **Inter** for body text.

The wordmark is not typeset in any of these.

## Assets

Generated, not hand-edited. `bun run --cwd apps/website brand` rewrites them
from the grid:

| File                                               | Use                    |
| -------------------------------------------------- | ---------------------- |
| `apps/website/public/brand/bunny-wordmark.svg`     | Wordmark on dark       |
| `apps/website/public/brand/bunny-wordmark-ink.svg` | Wordmark on light      |
| `apps/website/public/brand/bunny-icon-mono.svg`    | Mark, `currentColor`   |
| `apps/website/app/icon.svg`                        | Favicon                |
| `/og/home`, `/og/<integration>`                    | Social cards (runtime) |

## Avoid

- Any rabbit other than the mark: no illustrations, mascots, or carrots next to the name.
- A second accent color, outside of the exceptions above. Status colors (amber for warnings) stay inside the UI that needs them.
- Hyper's visual language: lightning, electric blue, chrome gradients, the slanted `HYPER` wordmark.
- Recoloring, slanting, or re-spacing the wordmark.
