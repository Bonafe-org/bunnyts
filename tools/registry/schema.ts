/**
 * JSON Schemas for the BunnyTS registry — published at stable, IDE-friendly URLs.
 *
 *   GET https://bunnyts.bonafe.org/schema.json                   -> bunny.config.json schema (alias)
 *   GET https://bunnyts.bonafe.org/schema/bunny-config.json      -> bunny.config.json schema
 *   GET https://bunnyts.bonafe.org/schema/registry-item.json     -> single-component manifest
 *   GET https://bunnyts.bonafe.org/schema/registry.json          -> registry index
 *   GET https://bunnyts.bonafe.org/schema/routes.json            -> output of `bunny routes --json`
 *
 * Pure constants — kept in their own module so consumers (the registry app,
 * the snapshot generator, the build tool) can import without pulling in the
 * live builder (which reads from disk).
 */

export const REGISTRY_ITEM_SCHEMA_URL =
  "https://bunnyts.bonafe.org/schema/registry-item.json" as const
export const REGISTRY_INDEX_SCHEMA_URL = "https://bunnyts.bonafe.org/schema/registry.json" as const
export const BUNNY_CONFIG_SCHEMA_URL = "https://bunnyts.bonafe.org/schema.json" as const

export const BUNNY_CONFIG_SCHEMA = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: BUNNY_CONFIG_SCHEMA_URL,
  title: "bunny.config.json",
  description: "Configuration for the BunnyTS CLI's registry workflow.",
  type: "object",
  properties: {
    $schema: { type: "string" },
    registryUrl: {
      type: "string",
      format: "uri",
      description: "Base URL of the BunnyTS registry. Defaults to https://bunnyts.bonafe.org.",
    },
    baseDir: {
      type: "string",
      description: "Where components are installed, relative to the project root.",
    },
    alias: {
      type: "string",
      description: "Import alias for installed components, or 'relative' for relative imports.",
    },
    tsx: {
      type: "boolean",
      description: "Whether the project uses TSX/JSX. Reserved for future use.",
    },
  },
  required: ["baseDir", "alias"],
  additionalProperties: false,
} as const

const PACKAGE_PERF_SCHEMA = {
  type: "object",
  properties: {
    tier: { type: "string", enum: ["zero", "sub-us", "us", "route", "io"] },
    scope: { type: "string", enum: ["hot-path", "route", "boot", "dev", "io"] },
    standalone: { type: "boolean" },
    bundle: {
      type: "object",
      properties: {
        minKb: { type: "number", minimum: 0 },
        gzipKb: { type: "number", minimum: 0 },
        externalDeps: { type: "integer", minimum: 0 },
        peerSdks: { type: "array", items: { type: "string" } },
      },
      required: ["minKb", "gzipKb", "externalDeps"],
      additionalProperties: false,
    },
    runtime: {
      type: "object",
      properties: {
        overheadUs: { type: ["number", "null"] },
        rpsDeltaPct: { type: ["number", "null"] },
      },
      required: ["overheadUs", "rpsDeltaPct"],
      additionalProperties: false,
    },
    tags: { type: "array", items: { type: "string" } },
  },
  required: ["tier", "scope", "bundle", "runtime", "tags"],
  additionalProperties: false,
} as const

export const REGISTRY_ITEM_SCHEMA = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: REGISTRY_ITEM_SCHEMA_URL,
  title: "BunnyTS registry component",
  description: "Manifest for a single component served at /r/<name>.json.",
  type: "object",
  properties: {
    $schema: { type: "string" },
    name: { type: "string", description: "Stable identifier (e.g. 'cors')." },
    version: { type: "string", description: "Semantic version of this snapshot." },
    title: { type: "string", description: "Human-readable display name." },
    description: { type: "string" },
    readme: { type: "string", description: "Full README markdown." },
    registryDeps: {
      type: "array",
      items: { type: "string" },
      description: "Other registry components this one depends on.",
    },
    peerDeps: {
      type: "object",
      additionalProperties: { type: "string" },
      description: "npm peer dependencies.",
    },
    optionalPeerDeps: {
      type: "object",
      additionalProperties: { type: "string" },
    },
    files: {
      type: "array",
      description: "All source files copied into the user's repo.",
      items: {
        type: "object",
        properties: {
          path: { type: "string" },
          contents: { type: "string" },
          sha256: { type: "string", pattern: "^[a-f0-9]{64}$" },
          target: {
            type: "string",
            description:
              "Optional override for where this file lands. Placeholders: @base/, @root/, @grok/, ~/.",
          },
        },
        required: ["path", "contents", "sha256"],
        additionalProperties: false,
      },
    },
    subpaths: {
      type: "object",
      additionalProperties: { type: "string" },
      description: "Subpath aliases mapping import suffix to file (without `.ts`).",
    },
    envVars: {
      type: "object",
      additionalProperties: { type: "string" },
      description:
        "Env vars appended to .env.local. Supports ${random:hex:N} and ${random:base64:N} resolved locally.",
    },
    docs: {
      type: "string",
      description: "Markdown blurb printed by the CLI after install.",
    },
    perf: PACKAGE_PERF_SCHEMA,
  },
  required: [
    "name",
    "version",
    "description",
    "readme",
    "registryDeps",
    "peerDeps",
    "optionalPeerDeps",
    "files",
    "subpaths",
  ],
  additionalProperties: true,
} as const

export const REGISTRY_INDEX_SCHEMA = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: REGISTRY_INDEX_SCHEMA_URL,
  title: "BunnyTS registry index",
  description: "Lightweight catalog served at /r/index.json.",
  type: "object",
  properties: {
    $schema: { type: "string" },
    schema: { const: 1 },
    generatedAt: { type: "string", format: "date-time" },
    source: { type: "string", format: "uri" },
    components: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          version: { type: "string" },
          title: { type: "string" },
          description: { type: "string" },
          registryDeps: { type: "array", items: { type: "string" } },
          fileCount: { type: "integer", minimum: 0 },
          perf: PACKAGE_PERF_SCHEMA,
        },
        required: ["name", "version", "description", "registryDeps", "fileCount"],
        additionalProperties: false,
      },
    },
  },
  required: ["schema", "generatedAt", "source", "components"],
  additionalProperties: true,
} as const

const STRING_LIST = { type: "array", items: { type: "string" } } as const

export const ROUTE_GRAPH_SCHEMA = {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://bunnyts.bonafe.org/schema/routes.json",
  title: "BunnyTS route graph",
  description: "What `bunny routes --json` prints. New fields may be added at any time.",
  type: "object",
  properties: {
    $schema: { type: "string" },
    schema: { const: 1 },
    entry: { type: "string", description: "The app's entry file, relative to the project." },
    routes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          method: { type: "string" },
          path: { type: "string" },
          name: { type: ["string", "null"] },
          summary: { type: ["string", "null"] },
          tags: STRING_LIST,
          version: { type: ["string", "null"] },
          deprecated: { type: "boolean" },
          internal: {
            type: "boolean",
            description: "Left out of the OpenAPI document and generated clients.",
          },
          mcp: { type: "boolean", description: "Offered to agents as an MCP tool." },
          auth: { type: "boolean", description: "A sign-in route, which gets stricter limits." },
          validates: {
            type: "array",
            items: { type: "string", enum: ["params", "query", "headers", "body"] },
            description: "Which parts of the request a schema checks.",
          },
          statuses: {
            type: "array",
            items: { type: "integer" },
            description: "Statuses with a declared schema.",
          },
          errors: { ...STRING_LIST, description: "Error codes the route declares." },
          client: {
            type: ["array", "null"],
            items: { type: "string" },
            description: "Keys that lead to the route in a typed client.",
          },
        },
        required: [
          "method",
          "path",
          "name",
          "summary",
          "tags",
          "version",
          "deprecated",
          "internal",
          "mcp",
          "auth",
          "validates",
          "statuses",
          "errors",
          "client",
        ],
        additionalProperties: true,
      },
    },
  },
  required: ["schema", "entry", "routes"],
  additionalProperties: true,
} as const
