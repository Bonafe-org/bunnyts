/**
 * Built-in scaffolding templates.
 *
 * After `bunny init`, the CLI installs each template's components from the
 * registry into `<baseDir>/<component>/`. Templates therefore have NO
 * runtime dependencies — `@bunnyts/*` imports resolve to that copied source
 * via tsconfig paths. The only `@bunnyts` package installed from npm is the
 * CLI, as a devDependency.
 */

export interface Template {
  readonly name: string
  readonly label: string
  readonly description: string
  /** Files emitted by `bunny init`. Paths are relative to the project root. */
  readonly files: Readonly<Record<string, string>>
  /** Components installed via `bunny add` after the files are written. */
  readonly components: readonly string[]
  /**
   * Peer deps that should land in `package.json` immediately.
   */
  readonly extraPeerDeps?: Readonly<Record<string, string>>
}

const MINIMAL_APP = `import { Bunny, ok } from "@bunnyts/core"

export default new Bunny()
  .get("/health", () => ok({ ok: true }))
  .get("/hello/:name", ({ params }) => ok({ hello: params.name }))
`

const MINIMAL_TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2024",
    "lib": ["ES2024", "DOM", "DOM.Iterable"],
    "module": "preserve",
    "moduleResolution": "bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "verbatimModuleSyntax": true,
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["@types/bun"],
    "paths": {
      "@bunnyts/*": ["./src/bunny/*", "./src/bunny/*/index.ts"]
    }
  },
  "include": ["src/**/*.ts", "test/**/*.ts"]
}
`

/**
 * Template `package.json`. `__BUNNY_CLI_VERSION__` is replaced by `init` with
 * the version of the running CLI so freshly-scaffolded projects pin against
 * the same release that scaffolded them.
 */
const MINIMAL_PKG = `{
  "name": "my-bunny-app",
  "type": "module",
  "private": true,
  "scripts": {
    "dev": "bun --hot --check src/app.ts",
    "start": "bun src/app.ts",
    "build": "bunny build src/app.ts",
    "test": "bun test",
    "typecheck": "bun check --no-script",
    "lint": "bun lint --no-script",
    "format": "bun fmt --no-script",
    "check": "bunny check"
  },
  "devDependencies": {
    "@types/bun": "^1.5.0",
    "@bunnyts/cli": "^__BUNNY_CLI_VERSION__"
  }
}
`

const API_APP = `import { Bunny, ok, route } from "@bunnyts/core"
import { log } from "@bunnyts/log"

const status = route.get("/health").handle(() => ok({ ok: true }))
const listUsers = route.get("/users").handle(() => ok([{ id: "u1", name: "Ada" }]))
const getUser = route.get("/users/:id").handle(({ params }) => ok({ id: params.id, name: "Ada" }))

export default new Bunny()
  // One structured log line per request.
  .use(log({ service: "my-bunny-app" }))
  .use([status, listUsers, getUser])
`

const AI_APP = `import { Bunny, ok, route } from "@bunnyts/core"
import { log } from "@bunnyts/log"
import { openapiHandlers } from "@bunnyts/openapi"

const status = route.get("/health").handle(() => ok({ ok: true }))

const listNotes = route
  .get("/notes")
  .meta({
    name: "listNotes",
    summary: "List all notes",
    mcp: { description: "List all stored notes" },
  })
  .handle(() => ok([{ id: "n1", title: "Welcome to BunnyTS" }]))

const getNote = route
  .get("/notes/:id")
  .meta({
    name: "getNote",
    summary: "Get a note by ID",
    mcp: { description: "Fetch a single note by its ID" },
  })
  .handle(({ params }) => ok({ id: params.id, title: "Welcome to BunnyTS" }))

const api = new Bunny().use([status, listNotes, getNote])

const oa = openapiHandlers(api.build(), {
  title: "my-bunny-app",
  version: "0.1.0",
})

// Plugins go on the app you export: hooks on a mounted sub-app don't run.
export default new Bunny()
  .use(log({ service: "my-bunny-app" }))
  .use(api)
  .get("/openapi.json", ({ req }) => oa.spec(req))
  .get("/docs", ({ req }) => oa.docs(req))
`

const PRODUCTION_APP = `import { Bunny, ok, route } from "@bunnyts/core"
import { cors } from "@bunnyts/cors"
import { health } from "@bunnyts/health"
import { log } from "@bunnyts/log"
import { openapiHandlers } from "@bunnyts/openapi"
import { rateLimit } from "@bunnyts/rate-limit"

const status = route.get("/health").handle(() => ok({ ok: true }))

const listItems = route
  .get("/items")
  .meta({ name: "listItems", summary: "List items", tags: ["items"] })
  .handle(() => ok([{ id: "item_1", name: "BunnyTS" }]))

const getItem = route
  .get("/items/:id")
  .meta({ name: "getItem", summary: "Get item by ID", tags: ["items"] })
  .handle(({ params }) => ok({ id: params.id, name: "BunnyTS" }))

const api = new Bunny()
  .use(rateLimit({ window: "1m", limit: 120 }))
  .use([status, listItems, getItem])

const oa = openapiHandlers(api.build(), {
  title: "my-bunny-app",
  version: "0.1.0",
})

// Plugins go on the app you export: hooks on a mounted sub-app don't run.
export default new Bunny()
  .use(log({ service: "my-bunny-app" }))
  .use(cors({ origin: ["http://localhost:3000", "http://localhost:5173"] }))
  .use(health())
  .use(api)
  .get("/openapi.json", ({ req }) => oa.spec(req))
  .get("/docs", ({ req }) => oa.docs(req))
`

const HEALTH_TEST = `import { describe, expect, test } from "bun:test"
import { invoke } from "@bunnyts/core"
import app from "../src/app.ts"

describe("app", () => {
  test("GET /health returns ok", async () => {
    const res = await invoke(app, { method: "GET", path: "/health" })
    expect(res.status).toBe(200)
    expect(res.data).toEqual({ ok: true })
  })
})
`

const GITIGNORE = `node_modules/
dist/
.env
.env.local
.env.*.local
*.log
`

const README = `# my-bunny-app

A BunnyTS app. The framework source lives under \`src/bunny/<component>/\` —
managed by the \`bunny\` CLI.

## Develop

\`\`\`bash
bun install
bun run dev
\`\`\`

## Manage components

The \`bunny\` CLI is a devDependency. Run it via \`bunx\` or \`bun run\`:

\`\`\`bash
bunx bunny list            # browse the registry
bunx bunny add             # interactive component picker
bunx bunny add cors        # add a component directly
bunx bunny diff            # inspect drift on installed components
bunx bunny update          # pull the latest registry versions
bunx bunny doctor          # verify project health
bunx bunny check           # lint, format, types, security, and doctor
\`\`\`
`

/**
 * Templates whose files are an example in `apps/examples/`, embedded by `tools/build-snapshots.ts`.
 * They are also the ones `bunny add --template` can add to an existing app.
 */
interface ExampleTemplate extends Omit<Template, "files"> {
  /** Lines added to `.gitignore`. */
  readonly ignore: readonly string[]
}

export const EXAMPLE_TEMPLATES: Record<string, ExampleTemplate> = {
  next: {
    name: "next",
    label: "Next.js",
    description: "An API with sessions, and a Next.js app typed from it",
    components: ["core", "log", "session", "client", "lint"],
    ignore: [".next/", "next-env.d.ts", "*.tsbuildinfo"],
  },
  "next-heroui": {
    name: "next-heroui",
    label: "Next.js with HeroUI",
    description: "The same Next.js app, with its pages built from HeroUI components",
    components: ["core", "log", "session", "client", "lint"],
    ignore: [".next/", "next-env.d.ts", "*.tsbuildinfo"],
  },
  desktop: {
    name: "desktop",
    label: "Desktop",
    description: "A Tauri app with its API inside, or on a server of yours",
    components: ["core", "log", "cors", "client", "lint"],
    ignore: [
      "*.sqlite",
      "*.sqlite-*",
      "src-tauri/binaries/",
      "src-tauri/gen/",
      "src-tauri/icons/",
      "src-tauri/target/",
      "ui/out/",
    ],
  },
  "desktop-next": {
    name: "desktop-next",
    label: "Desktop with Next.js",
    description: "The same Tauri app, with its page exported from Next.js",
    components: ["core", "log", "cors", "client", "lint"],
    ignore: [
      "*.sqlite",
      "*.sqlite-*",
      "*.tsbuildinfo",
      "next-env.d.ts",
      "src-tauri/binaries/",
      "src-tauri/gen/",
      "src-tauri/icons/",
      "src-tauri/target/",
      "ui/.next/",
      "ui/out/",
    ],
  },
}

/** A template with its files. The embedded ones are read only when asked for. */
export async function loadTemplate(name: string): Promise<Template | undefined> {
  if (Object.hasOwn(TEMPLATES, name)) return TEMPLATES[name]
  const example = Object.hasOwn(EXAMPLE_TEMPLATES, name) ? EXAMPLE_TEMPLATES[name] : undefined
  if (!example) return undefined
  const { EXAMPLE_FILES } = await import("./registry/template-snapshot.ts")
  const files = EXAMPLE_FILES[name]
  if (!files) throw new Error(`the files of template "${name}" are missing from this build`)
  const { ignore, ...template } = example
  return { ...template, files: { ...files, ".gitignore": `${GITIGNORE}${ignore.join("\n")}\n` } }
}

export const TEMPLATES: Record<string, Template> = {
  minimal: {
    name: "minimal",
    label: "Minimal",
    description: "Just the core",
    files: {
      "src/app.ts": MINIMAL_APP,
      "tsconfig.json": MINIMAL_TSCONFIG,
      "package.json": MINIMAL_PKG,
      "test/app.test.ts": HEALTH_TEST,
      ".gitignore": GITIGNORE,
      "README.md": README,
    },
    components: ["core", "lint"],
  },
  api: {
    name: "api",
    label: "API",
    description: "Structured logging",
    files: {
      "src/app.ts": API_APP,
      "tsconfig.json": MINIMAL_TSCONFIG,
      "package.json": MINIMAL_PKG,
      "test/app.test.ts": HEALTH_TEST,
      ".gitignore": GITIGNORE,
      "README.md": README,
    },
    components: ["core", "log", "lint"],
  },
  ai: {
    name: "ai",
    label: "AI-native",
    description: "OpenAPI docs and MCP tools",
    files: {
      "src/app.ts": AI_APP,
      "tsconfig.json": MINIMAL_TSCONFIG,
      "package.json": MINIMAL_PKG,
      "test/app.test.ts": HEALTH_TEST,
      ".gitignore": GITIGNORE,
      "README.md": README,
    },
    components: ["core", "log", "openapi", "mcp", "lint"],
  },
  production: {
    name: "production",
    label: "Production",
    description: "Logging, CORS, rate limits, health checks, docs",
    files: {
      "src/app.ts": PRODUCTION_APP,
      "tsconfig.json": MINIMAL_TSCONFIG,
      "package.json": MINIMAL_PKG,
      "test/app.test.ts": HEALTH_TEST,
      ".gitignore": GITIGNORE,
      "README.md": README,
    },
    components: ["core", "log", "cors", "rate-limit", "health", "openapi", "lint"],
  },
}
