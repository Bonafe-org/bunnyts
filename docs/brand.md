# BunnyTS brand

The identity is built from one idea: everything is drawn on a grid. The terminal
banner, the site hero, the favicon, and the social cards use the same block
letterforms and the same two colors, so the project looks the same in a shell as
it does in a browser.

## Name

- **BunnyTS** in prose. Never "Bunny TS", "Bunnyts", or "Bunny.ts".
- `bunny` for the CLI binary, `@bunnyts/*` for packages, `Bunny` for the class.
- `BUNNYTS` in capitals only inside the wordmark.

## Wordmark

Block capitals on a grid of 10×18 cells, five rows tall. `BUNNY` is set in bone
and `TS` in clover. There is no font: the letters are a grid in
[`apps/website/components/hero-mark.ts`](../apps/website/components/hero-mark.ts),
and the CLI prints the same grid in
[`packages/cli/src/banner.ts`](../packages/cli/src/banner.ts). Change a letter in
both places.

## Mark

A rabbit head in profile on a 100×100 grid: two ears of unequal height, a head
that runs forward past them, and a square eye. It is one path (`ICON_PATH`) and
reads at 16px. Use it alone wherever the wordmark does not fit.

## Color

| Token        | Value     | Use                                                                               |
| ------------ | --------- | --------------------------------------------------------------------------------- |
| `ink`        | `#0b0b0c` | Dark surfaces, the favicon tile                                                   |
| `bone`       | `#f3efe6` | The name, primary text on dark                                                    |
| `clover`     | `#c2f53a` | The accent: `TS`, the mark, selection, highlights                                 |
| `clover-ink` | `#3f6212` | The accent on light surfaces                                                      |
| `carrot`     | `#ff7a1a` | Rare signals only; never decoration                                               |
| `blood`      | `#ff1a2b` | The website's accent: the header mark, calls to action, the leading benchmark bar |

Colors are flat. No gradients, glows, or metallic effects on brand elements.
Clover on paper fails contrast, which is why the light theme swaps it for
`clover-ink`; do not use raw clover on a light background.

The website's landing page and header use `blood` on black where the rest of the
identity uses clover. The terminal banner, the favicon, the social cards, and
code highlighting are still clover; moving them is a separate change.

In the terminal: exact colors at 24-bit, `230`/`155` at 256 colors, bold white
and bold green at 16 colors, and plain text under `NO_COLOR`.

## Type

- **JetBrains Mono** for code, commands, labels, and metadata.
- **Geist** for display headings, **Inter** for body text.

The wordmark is not typeset in any of these.

## Landing page

The landing page is one scroll narrative over a full-screen image canvas, and
it is always dark. The images are listed in
[`apps/website/lib/landing-scenes.ts`](../apps/website/lib/landing-scenes.ts),
one per chapter, each with the position of its subject (so every screen shape
crops around it) and how much it is darkened under the text. The images live in
`apps/website/public/landing/` and always cover the whole screen. Images may be photographic and may carry
their own light and color: the "flat colors" rule above is about the wordmark,
the mark, and interface elements, not the canvas.

The canvas bends like a liquid under the pointer, and each chapter blurs away
before it would reach the header, so nothing ever scrolls across it.

The scroll narrative always runs, whatever the system's reduced-motion setting
says. The "Reduce motion" control in the landing page's footer turns it off
(it stores `"reduce"` in `localStorage["bunny:motion"]`): the chapters become
ordinary sections and nothing is pinned or animated.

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

- Rabbit illustrations, mascots, or carrots next to the name.
- Hyper's visual language: lightning, electric blue, chrome gradients, the slanted `HYPER` wordmark.
- Recoloring, slanting, or re-spacing the wordmark.
