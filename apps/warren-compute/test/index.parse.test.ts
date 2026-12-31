/** What the parser reads from a source file, and how imports become paths. */
import { describe, expect, test } from "bun:test"
import { IndexClient } from "../src/index/client.ts"
import { isSensitive, isSource, languageOf } from "../src/index/languages.ts"
import { parseSource } from "../src/index/parse.ts"
import { readAliases, readManifest, Resolver } from "../src/index/resolve.ts"

describe("parseSource", () => {
  const parsed = parseSource(
    "src/a.ts",
    [
      `import { z } from "zod"`,
      `import type { T } from "./types.ts"`,
      `export * from "./b.js"`,
      `import legacy = require("./legacy")`,
      `// a comment`,
      `export function run(input: string): number {`,
      `  return input.length`,
      `}`,
      `function hidden() {}`,
      `export const answer = 42, twice = (n: number) => n * 2`,
      `export class Store {`,
      `  #secret = 1`,
      `  private gone = 2`,
      `  size = 0`,
      `  get(key: string) { return import("./lazy.ts") }`,
      `}`,
      `export interface Shape { x: number }`,
      `export type Id = string`,
      `export enum Colour { Red }`,
      `namespace Inner {}`,
      `const late = require("./required.cjs")`,
      `export { hidden as visible }`,
      `export default function () {}`,
    ].join("\n"),
  )
  const byName = new Map(parsed.symbols.map((s) => [s.name, s]))

  test("lists declarations with kind, visibility and lines", () => {
    expect(
      parsed.symbols.map(
        (s) => `${s.exported ? "+" : "-"}${s.kind} ${s.name} ${s.startLine}-${s.endLine}`,
      ),
    ).toEqual([
      "+function run 6-8",
      "+function hidden 9-9",
      "+variable answer 10-10",
      "+function twice 10-10",
      "+class Store 11-16",
      "+property Store.size 14-14",
      "+method Store.get 15-15",
      "+interface Shape 17-17",
      "+type Id 18-18",
      "+enum Colour 19-19",
      "-namespace Inner 20-20",
      "-variable late 21-21",
      "+function default 23-23",
    ])
  })

  test("lists each import once, with how it was written", () => {
    expect(parsed.imports).toEqual([
      { specifier: "zod", kind: "import" },
      { specifier: "./types.ts", kind: "type" },
      { specifier: "./b.js", kind: "reexport" },
      { specifier: "./legacy", kind: "import" },
      { specifier: "./lazy.ts", kind: "dynamic" },
      { specifier: "./required.cjs", kind: "dynamic" },
    ])
  })

  test("a declaration's hash ignores comments and layout, not its content", () => {
    const again = parseSource(
      "x.ts",
      `export function run(input:string):number{ /* note */\n\n return input.length }`,
    ).symbols[0]!
    const other = parseSource(
      "x.ts",
      `export function run(input: string): number { return input.length + 1 }`,
    ).symbols[0]!
    expect(again.signatureHash).toBe(byName.get("run")!.signatureHash!)
    expect(other.signatureHash).not.toBe(byName.get("run")!.signatureHash!)
    expect(byName.get("answer")!.signatureHash).toBeUndefined()
  })

  test("a file that does not parse still yields what was read", () => {
    const broken = parseSource(
      "x.ts",
      `import a from "./a"\nexport function ok() {}\nexport const = `,
    )
    expect(broken.imports).toEqual([{ specifier: "./a", kind: "import" }])
    expect(broken.symbols.map((s) => s.name)).toContain("ok")
  })

  test("names that could not be stored are left out", () => {
    const long = "a".repeat(201)
    const out = parseSource(
      "x.ts",
      `export const ${long} = 1\nimport "${"b".repeat(501)}"\nimport "ok"`,
    )
    expect(out.symbols).toEqual([])
    expect(out.imports).toEqual([{ specifier: "ok", kind: "import" }])
  })

  test("more symbols than a file may store are cut and reported", () => {
    const many = Array.from({ length: 2100 }, (_, i) => `export const v${i} = ${i}`).join("\n")
    const out = parseSource("x.ts", many)
    expect(out.symbols).toHaveLength(2000)
    expect(out.truncated).toBe(true)
  })

  test("reads JSX and plain JavaScript", () => {
    expect(parseSource("v.tsx", `export const View = () => <div a="1" />`).symbols[0]!.kind).toBe(
      "function",
    )
    expect(parseSource("m.cjs", `module.exports = require("./n")`).imports).toEqual([
      { specifier: "./n", kind: "dynamic" },
    ])
  })
})

describe("Resolver", () => {
  const paths = new Set([
    "package.json",
    "src/a.ts",
    "src/b.ts",
    "src/view.tsx",
    "src/dir/index.ts",
    "src/data.json",
    "packages/core/package.json",
    "packages/core/src/index.ts",
    "packages/core/src/routing/match.ts",
    "packages/plain/package.json",
    "packages/plain/index.js",
    "packages/plain/lib/util.js",
  ])
  const manifests = [
    readManifest(
      "packages/core/package.json",
      JSON.stringify({
        name: "@scope/core",
        exports: {
          ".": { types: "./dist/index.d.ts", bun: "./src/index.ts" },
          "./routing/*": "./src/routing/*.ts",
          "./built": "./dist/built.js",
        },
      }),
    )!,
    readManifest("packages/plain/package.json", JSON.stringify({ name: "plain" }))!,
  ]
  const resolver = new Resolver(paths, manifests)
  const from = (specifier: string, file = "src/a.ts") => resolver.resolve(file, specifier)

  test("relative imports: as written, with an extension, .js for .ts, a directory", () => {
    expect(from("./b.ts")).toBe("src/b.ts")
    expect(from("./b")).toBe("src/b.ts")
    expect(from("./b.js")).toBe("src/b.ts")
    expect(from("./view.jsx")).toBe("src/view.tsx")
    expect(from("./dir")).toBe("src/dir/index.ts")
    expect(from("./data.json")).toBe("src/data.json")
    expect(from("../a", "src/dir/index.ts")).toBe("src/a.ts")
    expect(from(".", "src/dir/x.ts")).toBe("src/dir/index.ts")
  })

  test("nothing outside the repository, and nothing that is not there", () => {
    expect(from("./missing")).toBeUndefined()
    expect(from("../../etc/passwd")).toBeUndefined()
    expect(from("../../../src/a.ts")).toBeUndefined()
    expect(from("/abs/path")).toBeUndefined()
    expect(from("node:fs")).toBeUndefined()
    expect(from("zod")).toBeUndefined()
  })

  test("packages of the repository, through their exports", () => {
    expect(from("@scope/core")).toBe("packages/core/src/index.ts")
    expect(from("@scope/core/routing/match")).toBe("packages/core/src/routing/match.ts")
    expect(from("@scope/core/built")).toBeUndefined()
    expect(from("@scope/core/src/index.ts")).toBeUndefined()
    expect(from("plain")).toBe("packages/plain/index.js")
    expect(from("plain/lib/util")).toBe("packages/plain/lib/util.js")
  })

  test("a manifest that names no package is ignored", () => {
    expect(readManifest("package.json", "{}")).toBeNull()
    expect(readManifest("package.json", "not json")).toBeNull()
    expect(readManifest("package.json", "[1]")).toBeNull()
  })
})

describe("path aliases", () => {
  const files = new Set([
    "tsconfig.json",
    "src/app.ts",
    "src/lib/util.ts",
    "src/lib/deep/thing.ts",
    "src/components/button.tsx",
    "web/tsconfig.json",
    "web/pages/home.tsx",
    "web/ui/card.tsx",
    "packages/kit/package.json",
    "packages/kit/src/index.ts",
  ])
  const root = readAliases(
    "tsconfig.json",
    `{
      // comments and a trailing comma are allowed in these files
      "compilerOptions": {
        "paths": {
          "@/*": ["./src/*"],
          "@/lib/*": ["./src/lib/deep/*", "./src/lib/*"],
          "kit": ["./src/lib/util.ts"],
          "bad/*/*": ["./src/*"],
        },
      },
    }`,
  )!
  const web = readAliases(
    "web/tsconfig.json",
    `{ "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["ui/*"] } } }`,
  )!
  const kit = readManifest("packages/kit/package.json", `{"name":"kit","main":"src/index.ts"}`)!
  const resolver = new Resolver(files, [kit], [root, web])

  test("a pattern leads to the file it names", () => {
    expect(resolver.resolve("src/app.ts", "@/components/button")).toBe("src/components/button.tsx")
    expect(resolver.resolve("src/app.ts", "@/missing")).toBeUndefined()
  })

  test("the longest matching pattern wins, and its targets are tried in order", () => {
    expect(resolver.resolve("src/app.ts", "@/lib/thing")).toBe("src/lib/deep/thing.ts")
    expect(resolver.resolve("src/app.ts", "@/lib/util")).toBe("src/lib/util.ts")
  })

  test("an alias comes before a package of the same name", () => {
    expect(resolver.resolve("src/app.ts", "kit")).toBe("src/lib/util.ts")
    expect(new Resolver(files, [kit]).resolve("src/app.ts", "kit")).toBe(
      "packages/kit/src/index.ts",
    )
  })

  test("the nearest config applies, and baseUrl lets bare specifiers name files", () => {
    expect(resolver.resolve("web/pages/home.tsx", "@/card")).toBe("web/ui/card.tsx")
    expect(resolver.resolve("web/pages/home.tsx", "ui/card")).toBe("web/ui/card.tsx")
    // The root config sets no baseUrl, so a bare specifier there is not a file.
    expect(resolver.resolve("src/app.ts", "src/lib/util")).toBeUndefined()
  })

  test("an alias cannot lead outside the repository", () => {
    const escaping = readAliases(
      "tsconfig.json",
      `{"compilerOptions":{"baseUrl":"../..","paths":{"up/*":["../../*"]}}}`,
    )!
    const outside = new Resolver(files, [], [escaping])
    expect(outside.resolve("src/app.ts", "up/src/app")).toBeUndefined()
    expect(outside.resolve("src/app.ts", "src/app")).toBeUndefined()
  })

  test("a config without aliases, or that is not an object, is ignored", () => {
    expect(readAliases("tsconfig.json", `{"compilerOptions":{"strict":true}}`)).toBeNull()
    expect(readAliases("tsconfig.json", `[]`)).toBeNull()
    expect(readAliases("tsconfig.json", `not json`)).toBeNull()
    expect(root.patterns.map(([pattern]) => pattern)).toEqual(["@/*", "@/lib/*", "kit"])
  })

  test("the same aliases apply over another set of files", () => {
    const fewer = resolver.over(new Set(["src/app.ts", "src/components/button.tsx"]))
    expect(fewer.resolve("src/app.ts", "@/components/button")).toBe("src/components/button.tsx")
    expect(fewer.resolve("src/app.ts", "@/lib/util")).toBeUndefined()
  })
})

describe("IndexClient", () => {
  const options = { token: "t", projectId: "01a2c32b-73b3-75e8-a654-508cf3de5545" }

  test("refuses to send a token over plain HTTP to another machine", () => {
    expect(() => new IndexClient({ ...options, url: "http://warren.example.com" })).toThrow()
    expect(() => new IndexClient({ ...options, url: "ftp://127.0.0.1" })).toThrow()
    expect(() => new IndexClient({ ...options, url: "http://127.0.0.1:7500" })).not.toThrow()
    expect(() => new IndexClient({ ...options, url: "https://warren.example.com" })).not.toThrow()
  })

  test("refuses a project id that could change the request path", () => {
    expect(
      () => new IndexClient({ ...options, url: "http://127.0.0.1", projectId: "../../actors" }),
    ).toThrow()
  })
})

describe("file rules", () => {
  test("language by extension", () => {
    expect(languageOf("a/b.TS")).toBe("typescript")
    expect(languageOf("x.mjs")).toBe("javascript")
    expect(languageOf("README.md")).toBe("markdown")
    expect(languageOf("Makefile")).toBe("other")
    expect(languageOf(".gitignore")).toBe("other")
    expect(isSource("a.tsx")).toBe(true)
    expect(isSource("a.json")).toBe(false)
  })

  test("names that suggest credentials", () => {
    for (const path of [
      ".env",
      "apps/x/.env.local",
      ".ENV.production",
      "certs/server.pem",
      "k/tls.key",
      "home/id_rsa",
      "id_ed25519.pub",
      ".npmrc",
      "config/credentials.json",
      "secrets.yaml",
      "secret.txt",
    ]) {
      expect(isSensitive(path)).toBe(true)
    }
    for (const path of [
      "src/env.ts",
      "environment.md",
      "keys.ts",
      "src/secrets/store.ts",
      "src/secrets.ts",
      "credentials.test.ts",
      "public.keys.md",
    ]) {
      expect(isSensitive(path)).toBe(false)
    }
  })
})
