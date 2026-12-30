#!/usr/bin/env bun
/**
 * Builds `@bunnyts/client` into a folder that any runtime can install: JavaScript and
 * declarations, with no `.ts` entry points and nothing from `@bunnyts/core`.
 *
 *   bun run tools/build-client.ts [outDir]     (default: packages/client/dist-npm)
 *
 * The workspace keeps using the package's source. Only the root entry and
 * `./tanstack-query` are built: `./codegen` needs core's manifest type and runs
 * inside the CLI, which loads it from source.
 */

import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"

const ROOT = resolve(import.meta.dir, "..")
const CLIENT = join(ROOT, "packages/client")
const ENTRIES = ["index", "tanstack-query"] as const

export async function buildClient(outDir: string): Promise<void> {
  await rm(outDir, { recursive: true, force: true })
  const dist = join(outDir, "dist")
  await mkdir(dist, { recursive: true })

  const built = await Bun.build({
    entrypoints: ENTRIES.map((name) => join(CLIENT, "src", `${name}.ts`)),
    outdir: dist,
    format: "esm",
    target: "browser",
    splitting: true,
    minify: false,
  })
  if (!built.success) {
    for (const log of built.logs) console.error(log)
    throw new Error("build-client: bundling failed")
  }

  const tsconfig = join(outDir, "tsconfig.build.json")
  await writeFile(
    tsconfig,
    JSON.stringify({
      extends: join(ROOT, "tsconfig.base.json"),
      compilerOptions: {
        noEmit: false,
        declaration: true,
        emitDeclarationOnly: true,
        rewriteRelativeImportExtensions: true,
        rootDir: join(CLIENT, "src"),
        outDir: dist,
        // The published types must stand without Bun's or core's.
        types: [],
      },
      files: ENTRIES.map((name) => join(CLIENT, "src", `${name}.ts`)),
    }),
  )
  const tsc = Bun.spawn(["bun", "x", "tsc", "-p", tsconfig], {
    cwd: ROOT,
    stdout: "inherit",
    stderr: "inherit",
  })
  if ((await tsc.exited) !== 0) throw new Error("build-client: declaration emit failed")
  await rm(tsconfig)

  for await (const file of new Bun.Glob("**/*.{js,d.ts}").scan(dist)) {
    const path = join(dist, file)
    const text = await readFile(path, "utf8")
    // A declaration that imports core would not resolve for someone who installed only this package.
    if (/from\s+["']@bunnyts\/core/.test(text) || /import\(["']@bunnyts\/core/.test(text)) {
      throw new Error(`build-client: dist/${file} imports @bunnyts/core`)
    }
    // tsc keeps the `.ts` of a relative import in a declaration; the files next to it are `.d.ts`.
    if (file.endsWith(".d.ts")) {
      await writeFile(path, text.replace(/(from\s+["']\.{1,2}\/[^"']+)\.ts(["'])/g, "$1.js$2"))
    }
  }

  const source = JSON.parse(await readFile(join(CLIENT, "package.json"), "utf8")) as {
    name: string
    version: string
    description: string
    license: string
    repository: unknown
  }
  const entry = (name: string) => ({
    types: `./dist/${name}.d.ts`,
    default: `./dist/${name}.js`,
  })
  await writeFile(
    join(outDir, "package.json"),
    `${JSON.stringify(
      {
        name: source.name,
        version: source.version,
        type: "module",
        description: source.description,
        license: source.license,
        repository: source.repository,
        sideEffects: false,
        files: ["dist", "LICENSE", "README.md"],
        exports: { ".": entry("index"), "./tanstack-query": entry("tanstack-query") },
      },
      null,
      2,
    )}\n`,
  )
  await cp(join(CLIENT, "README.md"), join(outDir, "README.md"))
  await cp(join(ROOT, "LICENSE"), join(outDir, "LICENSE"))
}

if (import.meta.main) {
  const outDir = resolve(process.argv[2] ?? join(CLIENT, "dist-npm"))
  await buildClient(outDir)
  console.log(`built @bunnyts/client into ${outDir}`)
}
