#!/usr/bin/env bun
/**
 * Writes the downloadable brand SVGs from the grid in `components/hero-mark.ts`,
 * so the files in `public/brand/` can never drift from the wordmark the site draws.
 *
 *   bun run brand
 */

import { resolve } from "node:path"
import {
  BRAND,
  ICON_EYE_PATH,
  ICON_PATH,
  ICON_SIZE,
  MARK_HEIGHT,
  MARK_WIDTH,
  NAME_PATH,
  SUFFIX_PATH,
} from "../components/hero-mark"

const ROOT = resolve(import.meta.dir, "..")
const INK_ON_PAPER = "#181715"

function wordmark(name: string, suffix: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_WIDTH} ${MARK_HEIGHT}">
  <title>BunnyTS</title>
  <!-- Block capitals on a 10x18 grid; no font is involved. -->
  <path fill="${name}" d="${NAME_PATH}"/>
  <path fill="${suffix}" d="${SUFFIX_PATH}"/>
</svg>
`
}

function icon(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ICON_SIZE} ${ICON_SIZE}">
  <title>BunnyTS</title>
${body}
</svg>
`
}

const files: Readonly<Record<string, string>> = {
  "public/brand/bunny-wordmark.svg": wordmark(BRAND.white, BRAND.blood),
  "public/brand/bunny-wordmark-ink.svg": wordmark(INK_ON_PAPER, BRAND.bloodInk),
  "public/brand/bunny-icon-mono.svg": icon(`  <path fill="currentColor" d="${ICON_PATH}"/>`),
  "app/icon.svg": icon(
    `  <rect width="${ICON_SIZE}" height="${ICON_SIZE}" fill="${BRAND.ink}"/>\n  <path fill="${BRAND.white}" d="${ICON_PATH}"/>\n  <path fill="${BRAND.blood}" d="${ICON_EYE_PATH}"/>`,
  ),
}

for (const [path, contents] of Object.entries(files)) {
  await Bun.write(resolve(ROOT, path), contents)
  console.log(`wrote ${path}`)
}
