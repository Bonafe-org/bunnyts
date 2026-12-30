/**
 * Projects in the address: deflated JSON, base64url, after `#code=`. The fragment never reaches
 * the server. Whatever arrives this way is untrusted and is checked before it is used.
 */
import { deflateSync, inflateSync, strFromU8, strToU8, zipSync } from "fflate"
import type { PlaygroundProject, PlaygroundRequest } from "./protocol"

export const MAX_FILES = 20
export const MAX_PROJECT_CHARS = 200_000
const FILE_PATH = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*\.ts$/
const HASH_PREFIX = "#code="

export function isValidFilePath(path: string): boolean {
  return path.length <= 120 && FILE_PATH.test(path)
}

/** A project with safe paths and bounded size, or `undefined`. */
export function parseProject(value: unknown): PlaygroundProject | undefined {
  if (typeof value !== "object" || value === null) return undefined
  const { files, entry } = value as { files?: unknown; entry?: unknown }
  if (typeof entry !== "string" || typeof files !== "object" || files === null) return undefined
  const entries = Object.entries(files)
  if (entries.length === 0 || entries.length > MAX_FILES) return undefined
  let chars = 0
  for (const [path, source] of entries) {
    if (!isValidFilePath(path) || typeof source !== "string") return undefined
    chars += source.length
  }
  if (chars > MAX_PROJECT_CHARS || !Object.hasOwn(files, entry)) return undefined
  return { files: Object.fromEntries(entries) as Record<string, string>, entry }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

const METHOD = /^[A-Z]{3,7}$/
const MAX_REQUEST_CHARS = 20_000

/** A request with bounded, string-only fields, or `undefined`. */
export function parseRequest(value: unknown): PlaygroundRequest | undefined {
  if (typeof value !== "object" || value === null) return undefined
  const { method, path, headers, body } = value as Record<string, unknown>
  if (typeof method !== "string" || !METHOD.test(method)) return undefined
  if (typeof path !== "string" || path.length > 2000) return undefined
  if (typeof headers !== "object" || headers === null) return undefined
  const pairs = Object.entries(headers)
  if (pairs.length > 50 || pairs.some(([, header]) => typeof header !== "string")) return undefined
  if (body !== undefined && (typeof body !== "string" || body.length > MAX_REQUEST_CHARS)) {
    return undefined
  }
  return {
    method,
    path,
    headers: Object.fromEntries(pairs) as Record<string, string>,
    ...(body === undefined ? {} : { body }),
  }
}

export interface SharedPlayground {
  readonly project: PlaygroundProject
  /** The request the sharer had built, so the link shows the same response. */
  readonly request?: PlaygroundRequest
}

export function encodeProjectHash(project: PlaygroundProject, request?: PlaygroundRequest): string {
  const json = JSON.stringify({ files: project.files, entry: project.entry, request })
  return `${HASH_PREFIX}${toBase64Url(deflateSync(strToU8(json), { level: 9 }))}`
}

export function decodeProjectHash(hash: string): SharedPlayground | undefined {
  if (!hash.startsWith(HASH_PREFIX)) return undefined
  try {
    const compressed = fromBase64Url(hash.slice(HASH_PREFIX.length))
    // Bounds the inflated size before it is parsed: a small fragment can inflate a lot.
    const inflated = inflateSync(compressed, { out: new Uint8Array(MAX_PROJECT_CHARS * 4 + 1024) })
    const value: unknown = JSON.parse(strFromU8(inflated))
    const project = parseProject(value)
    if (!project) return undefined
    const request = parseRequest((value as { request?: unknown }).request)
    return request ? { project, request } : { project }
  } catch {
    return undefined
  }
}

/** `@bunnyts/*` components a project imports besides core, by the name `bunny add` takes. */
export function importedComponents(project: PlaygroundProject): readonly string[] {
  const names = new Set<string>()
  for (const source of Object.values(project.files)) {
    for (const match of source.matchAll(/from\s+["']@bunnyts\/([a-z0-9-]+)["']/g)) {
      if (match[1] !== "core") names.add(match[1]!)
    }
  }
  return [...names].sort()
}

/** External packages a project imports, which `bun add` installs. */
export function importedPackages(project: PlaygroundProject): readonly string[] {
  const names = new Set<string>()
  for (const source of Object.values(project.files)) {
    for (const match of source.matchAll(/from\s+["']([a-z][a-z0-9-]*)["']/g)) names.add(match[1]!)
  }
  return [...names].sort()
}

/**
 * The commands that turn the download into a running app. They are the Quick Start's own:
 * `bun create bunnyts` makes the project and installs core, and the sources replace its sample.
 */
export function localRunSteps(project: PlaygroundProject): readonly string[] {
  const components = importedComponents(project)
  const packages = importedPackages(project)
  return [
    "bun create bunnyts my-api",
    "cd my-api",
    ...(components.length > 0 ? [`bunx bunny add ${components.join(" ")}`] : []),
    ...(packages.length > 0 ? [`bun add ${packages.join(" ")}`] : []),
    "cp -r ../bunny-playground/src/. src/",
    "bun run dev",
  ]
}

function readme(project: PlaygroundProject): string {
  return `# BunnyTS playground project

The source files of a project from https://bunnyts.bonafe.org/playground.

## Run it with Bun

Create a BunnyTS project next to this folder, then copy these sources over its sample app:

\`\`\`bash
${localRunSteps(project).join("\n")}
\`\`\`

The server listens on http://localhost:3000. \`${project.entry}\` exports the app, which is
what Bun serves.
`
}

/** The download: the project's sources and how to run them. */
export function zipProject(project: PlaygroundProject): Uint8Array {
  const files: Record<string, string> = { ...project.files, "README.md": readme(project) }
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, source]) => [`bunny-playground/${path}`, strToU8(source)]),
    ),
  )
}
