/** Builds the page into `dist/`: one HTML file with hashed script and style beside it. */
import { rm } from "node:fs/promises"
import { join } from "node:path"
import tailwind from "bun-plugin-tailwind"

export const DIST_DIR = join(import.meta.dir, "..", "dist")

export async function buildPanel(): Promise<void> {
  await rm(DIST_DIR, { recursive: true, force: true })
  const result = await Bun.build({
    entrypoints: [join(import.meta.dir, "..", "index.html")],
    outdir: DIST_DIR,
    plugins: [tailwind],
    minify: true,
    target: "browser",
  })
  if (!result.success) {
    throw new AggregateError(result.logs, "the panel did not build")
  }
}

if (import.meta.main) await buildPanel()
