/** Content hashes, which every id in Akasha is made from. */

export function sha256(text: string | Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(text).digest("hex")
}

/** A short id for content: `prefix_` and the first 16 hex digits of its hash. */
export function contentId(prefix: string, ...parts: readonly unknown[]): string {
  return `${prefix}_${sha256(JSON.stringify(parts)).slice(0, 16)}`
}
