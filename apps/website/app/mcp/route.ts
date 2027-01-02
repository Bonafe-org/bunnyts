/**
 * `* /mcp` — JSON-RPC 2.0 endpoint exposing the registry and the documentation to AI assistants.
 *
 * Registry tools:
 *   listComponents          — full catalog (name + version + description + deps).
 *   searchComponent {q}     — substring filter on name/title/description.
 *   getComponent    {name}  — full manifest (files + readme + deps).
 *   previewComponent{name}  — manifest minus file contents (lightweight).
 *   getReadme       {name}  — just the README markdown.
 *
 * Documentation tools (`lib/mcp-docs.ts`):
 *   listDocs   {kind?}          — every guide, package page and lesson.
 *   searchDocs {q, kind?, limit?} — full-text search with snippets.
 *   getDoc     {path}           — one page as clean Markdown.
 *
 *   GET — returns a help payload listing the tools and setup snippets for
 *         Grok Build and Claude Code. Useful for sanity-checking the endpoint
 *         in a browser.
 *   POST — JSON-RPC: `initialize`, `ping`, `tools/list`, `tools/call`. A message without
 *         an `id` is a notification (`notifications/initialized`) and gets `202` with no body.
 */

import { loadManifests } from "@/lib/manifests"
import { docsTools, errorForCaller, type McpTool as Tool, rpcError } from "@/lib/mcp-docs"

/** MCP revisions this endpoint speaks, newest first. It is stateless request/response JSON. */
const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const

const INSTRUCTIONS =
  "BunnyTS registry and documentation. For how something works, call searchDocs then getDoc. For a component's source, call searchComponent then getComponent."

interface JsonRpcRequest {
  readonly jsonrpc: "2.0"
  readonly id?: number | string | null
  readonly method: string
  readonly params?: unknown
}

interface JsonRpcResponse {
  readonly jsonrpc: "2.0"
  readonly id: number | string | null
  readonly result?: unknown
  readonly error?: { code: number; message: string; data?: unknown }
}

async function buildTools(): Promise<readonly Tool[]> {
  const { index, byName } = await loadManifests()
  const lookup = (name: unknown) => {
    if (typeof name !== "string") throw rpcError(-32602, "name must be a string")
    const m = byName.get(name)
    if (!m) throw rpcError(-32602, `unknown component: ${name}`)
    return m
  }

  return [
    {
      name: "listComponents",
      description: "List every component in the BunnyTS registry with its description and deps.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      async invoke() {
        return index.components
      },
    },
    {
      name: "searchComponent",
      description:
        "Substring search across name, title and description. Returns matching index entries.",
      inputSchema: {
        type: "object",
        properties: { q: { type: "string", description: "Case-insensitive query string." } },
        required: ["q"],
        additionalProperties: false,
      },
      async invoke(args) {
        const q = String(args.q ?? "").toLowerCase()
        return index.components.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.title?.toLowerCase().includes(q) ||
            c.description.toLowerCase().includes(q) ||
            c.registryDeps.some((d) => d.toLowerCase().includes(q)),
        )
      },
    },
    {
      name: "getComponent",
      description: "Return the full manifest (files, readme, deps) for a single component.",
      inputSchema: {
        type: "object",
        properties: { name: { type: "string" } },
        required: ["name"],
        additionalProperties: false,
      },
      async invoke(args) {
        return lookup(args.name)
      },
    },
    {
      name: "previewComponent",
      description: "Lightweight preview — manifest minus file contents.",
      inputSchema: {
        type: "object",
        properties: { name: { type: "string" } },
        required: ["name"],
        additionalProperties: false,
      },
      async invoke(args) {
        const m = lookup(args.name)
        return {
          name: m.name,
          version: m.version,
          description: m.description,
          registryDeps: m.registryDeps,
          peerDeps: m.peerDeps,
          optionalPeerDeps: m.optionalPeerDeps,
          fileList: m.files.map((f) => f.path),
          subpaths: m.subpaths,
          ...(m.perf !== undefined && { perf: m.perf }),
        }
      },
    },
    {
      name: "getReadme",
      description: "Return the README markdown for a component.",
      inputSchema: {
        type: "object",
        properties: { name: { type: "string" } },
        required: ["name"],
        additionalProperties: false,
      },
      async invoke(args) {
        const m = lookup(args.name)
        return { name: m.name, readme: m.readme }
      },
    },
    ...docsTools(),
  ]
}

export async function GET(): Promise<Response> {
  const tools = await buildTools()
  return new Response(
    JSON.stringify({
      endpoint: "https://bunnyts.bonafe.org/mcp",
      protocol: "json-rpc-2.0",
      methods: ["initialize", "ping", "tools/list", "tools/call"],
      protocolVersions: PROTOCOL_VERSIONS,
      tools: tools.map((t) => ({ name: t.name, description: t.description })),
      snippet: {
        grokBuild: "grok mcp add --transport http bunny https://bunnyts.bonafe.org/mcp",
        claudeCode: "claude mcp add --transport http bunny https://bunnyts.bonafe.org/mcp",
        "~/.grok/config.toml": '[mcp_servers.bunny]\nurl = "https://bunnyts.bonafe.org/mcp"',
      },
    }),
    { headers: { "content-type": "application/json" } },
  )
}

export async function POST(req: Request): Promise<Response> {
  let msg: JsonRpcRequest
  try {
    msg = (await req.json()) as JsonRpcRequest
  } catch {
    return rpcResponse(null, { code: -32700, message: "parse error" }, 400)
  }
  if (typeof msg !== "object" || msg === null || typeof msg.method !== "string") {
    return rpcResponse(null, { code: -32600, message: "invalid request" }, 400)
  }
  // A notification expects no answer: `notifications/initialized` after the handshake.
  if (msg.id === undefined) return new Response(null, { status: 202 })
  const id = msg.id ?? null
  try {
    switch (msg.method) {
      case "initialize": {
        const asked = (msg.params as { protocolVersion?: unknown } | undefined)?.protocolVersion
        const protocolVersion =
          PROTOCOL_VERSIONS.find((version) => version === asked) ?? PROTOCOL_VERSIONS[0]
        return rpcOk(id, {
          protocolVersion,
          serverInfo: { name: "bunnyts.bonafe.org", version: "1.1.0" },
          capabilities: { tools: {} },
          instructions: INSTRUCTIONS,
        })
      }
      case "ping":
        return rpcOk(id, {})
      case "tools/list": {
        const tools = await buildTools()
        return rpcOk(id, {
          tools: tools.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          })),
        })
      }
      case "tools/call": {
        const params = (msg.params ?? {}) as { name?: string; arguments?: Record<string, unknown> }
        const tools = await buildTools()
        const tool = tools.find((t) => t.name === params.name)
        if (!tool) return rpcResponse(id, { code: -32601, message: `unknown tool: ${params.name}` })
        const result = await tool.invoke(params.arguments ?? {})
        return rpcOk(id, { content: [{ type: "text", text: JSON.stringify(result) }] })
      }
      default:
        return rpcResponse(id, { code: -32601, message: `method not found: ${msg.method}` })
    }
  } catch (err) {
    return rpcResponse(id, errorForCaller(err))
  }
}

function rpcOk(id: number | string | null, result: unknown): Response {
  const body: JsonRpcResponse = { jsonrpc: "2.0", id, result }
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  })
}

function rpcResponse(
  id: number | string | null,
  error: { code: number; message: string; data?: unknown },
  status = 200,
): Response {
  const body: JsonRpcResponse = { jsonrpc: "2.0", id, error }
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}
