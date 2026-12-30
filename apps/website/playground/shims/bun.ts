/**
 * Browser stand-ins for the `Bun.*` APIs that core touches while handling a request. They
 * exist only inside the playground's worker; nothing in `packages/` imports them.
 */

export interface CookieOptions {
  readonly domain?: string
  readonly path?: string
  readonly expires?: Date | number | string
  readonly maxAge?: number
  readonly secure?: boolean
  readonly httpOnly?: boolean
  readonly sameSite?: "strict" | "lax" | "none"
  readonly partitioned?: boolean
}

interface CookieInit extends CookieOptions {
  readonly name: string
  readonly value?: string | undefined
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

function serialize({ name, value = "", ...options }: CookieInit): string {
  const parts = [`${name}=${encodeURIComponent(value)}`]
  if (options.domain) parts.push(`Domain=${options.domain}`)
  parts.push(`Path=${options.path ?? "/"}`)
  if (options.expires !== undefined) {
    parts.push(`Expires=${new Date(options.expires).toUTCString()}`)
  }
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.trunc(options.maxAge)}`)
  if (options.secure) parts.push("Secure")
  if (options.httpOnly) parts.push("HttpOnly")
  if (options.partitioned) parts.push("Partitioned")
  parts.push(`SameSite=${capitalize(options.sameSite ?? "lax")}`)
  return parts.join("; ")
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** The part of `Bun.CookieMap` that request handlers use: read, set, delete, serialize. */
export class CookieMap {
  readonly #values = new Map<string, string>()
  /** Cookies changed during this request, by name; the value is the `Set-Cookie` line. */
  readonly #changes = new Map<string, string>()

  constructor(
    init: string | Readonly<Record<string, string>> | readonly (readonly [string, string])[] = "",
  ) {
    if (typeof init === "string") {
      for (const pair of init.split(";")) {
        const equals = pair.indexOf("=")
        if (equals === -1) continue
        const name = pair.slice(0, equals).trim()
        if (name && !this.#values.has(name)) {
          this.#values.set(name, decode(pair.slice(equals + 1).trim()))
        }
      }
      return
    }
    for (const [name, value] of Array.isArray(init) ? init : Object.entries(init)) {
      this.#values.set(name, value)
    }
  }

  get size(): number {
    return this.#values.size
  }

  get(name: string): string | null {
    return this.#values.get(name) ?? null
  }

  has(name: string): boolean {
    return this.#values.has(name)
  }

  set(nameOrInit: string | CookieInit, value?: string, options?: CookieOptions): void {
    const init: CookieInit =
      typeof nameOrInit === "string" ? { ...options, name: nameOrInit, value } : nameOrInit
    this.#values.set(init.name, init.value ?? "")
    this.#changes.set(init.name, serialize(init))
  }

  delete(nameOrInit: string | Pick<CookieInit, "name" | "domain" | "path">): void {
    const init = typeof nameOrInit === "string" ? { name: nameOrInit } : nameOrInit
    this.#values.delete(init.name)
    this.#changes.set(init.name, serialize({ ...init, value: "", expires: 0 }))
  }

  toSetCookieHeaders(): string[] {
    return [...this.#changes.values()]
  }

  toJSON(): Record<string, string> {
    return Object.fromEntries(this.#values)
  }

  entries(): IterableIterator<[string, string]> {
    return this.#values.entries()
  }

  keys(): IterableIterator<string> {
    return this.#values.keys()
  }

  values(): IterableIterator<string> {
    return this.#values.values()
  }

  forEach(callback: (value: string, name: string, map: CookieMap) => void): void {
    for (const [name, value] of this.#values) callback(value, name, this)
  }

  [Symbol.iterator](): IterableIterator<[string, string]> {
    return this.#values.entries()
  }
}

const FNV_OFFSET = 0xcbf29ce484222325n
const FNV_PRIME = 0x100000001b3n

/**
 * Stands in for `Bun.hash.xxHash3`. It is FNV-1a, not xxHash3: stable and well spread, which
 * is all an ETag needs, but the values differ from the ones Bun produces.
 */
export function xxHash3(input: string | ArrayBufferView | ArrayBufferLike): bigint {
  const bytes =
    typeof input === "string"
      ? new TextEncoder().encode(input)
      : ArrayBuffer.isView(input)
        ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
        : new Uint8Array(input)
  let hash = FNV_OFFSET
  for (const byte of bytes) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * FNV_PRIME)
  }
  return hash
}

function onlyInBun(api: string): never {
  throw new Error(
    `${api} needs the Bun runtime, so it does not run in the playground. ` +
      "Export the app instead (`export default app`): the playground calls `app.fetch()` for " +
      "you. Download the project to run it with Bun.",
  )
}

/** What the worker installs as the global `Bun`. */
export const bunShim = {
  CookieMap,
  hash: { xxHash3 },
  serve: () => onlyInBun("Bun.serve() / .listen()"),
  file: () => onlyInBun("Bun.file()"),
}
