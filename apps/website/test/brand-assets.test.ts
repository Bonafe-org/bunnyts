// The downloadable wordmark must be portable without a font or website stylesheet.
import { expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { BRAND, ICON_PATH, NAME_PATH, SUFFIX_PATH } from "../components/hero-mark"

const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8")

test("white and ink wordmarks share one grid-drawn, font-independent silhouette", async () => {
  const white = await read("../public/brand/bunny-wordmark.svg")
  const ink = await read("../public/brand/bunny-wordmark-ink.svg")
  expect(white).toContain(`d="${NAME_PATH}"`)
  expect(white).toContain(`d="${SUFFIX_PATH}"`)
  expect(white).not.toContain("<text")
  expect(ink).toContain('fill="#181715"')
  expect(
    white
      .replace(`fill="${BRAND.white}"`, 'fill="#181715"')
      .replace(`fill="${BRAND.blood}"`, `fill="${BRAND.bloodInk}"`),
  ).toBe(ink)
})

test("the favicon and the mono icon draw the same mark", async () => {
  for (const path of ["../app/icon.svg", "../public/brand/bunny-icon-mono.svg"]) {
    expect(await read(path)).toContain(`d="${ICON_PATH}"`)
  }
})

test("no upstream brand asset is left in public/", async () => {
  const publicDir = fileURLToPath(new URL("../public", import.meta.url))
  const files = await Array.fromAsync(new Bun.Glob("**/*").scan(publicDir))
  expect(files.filter((file) => /hyper/i.test(file))).toEqual([])
})
