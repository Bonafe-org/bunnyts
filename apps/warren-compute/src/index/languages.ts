/** Which files the indexer takes, what language each is, and which it never opens. */

const BY_EXTENSION: Readonly<Record<string, string>> = {
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  cts: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  json: "json",
  md: "markdown",
  mdx: "mdx",
  sql: "sql",
  css: "css",
  html: "html",
  yml: "yaml",
  yaml: "yaml",
  toml: "toml",
  sh: "shell",
  blood: "blood",
  py: "python",
  go: "go",
  rs: "rust",
}

/** File names that usually hold credentials. Such a file is not hashed, read or listed. */
const SENSITIVE: readonly RegExp[] = [
  /^\.env(\..*)?$/,
  /\.(pem|key|p12|pfx|jks|keystore)$/,
  /^id_(rsa|dsa|ecdsa|ed25519)(\..*)?$/,
  /^\.(npmrc|netrc|pgpass)$/,
  // Data files only: `secrets.ts` is source code about secrets, not a store of them.
  /^(credentials|secrets?)(\.(json|ya?ml|toml|txt|ini|env|properties))?$/,
]

const baseName = (path: string): string => path.slice(path.lastIndexOf("/") + 1)

function extension(path: string): string {
  const name = baseName(path)
  const dot = name.lastIndexOf(".")
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase()
}

export function languageOf(path: string): string {
  return BY_EXTENSION[extension(path)] ?? "other"
}

/** True for a file whose declarations and imports the indexer can read. */
export function isSource(path: string): boolean {
  const language = languageOf(path)
  return language === "typescript" || language === "javascript"
}

export function isSensitive(path: string): boolean {
  const name = baseName(path).toLowerCase()
  return SENSITIVE.some((shape) => shape.test(name))
}

export function isPackageManifest(path: string): boolean {
  return baseName(path) === "package.json"
}

/** A config whose `paths` and `baseUrl` say where non-relative imports lead. */
export function isAliasConfig(path: string): boolean {
  const name = baseName(path)
  return name === "tsconfig.json" || name === "jsconfig.json"
}
