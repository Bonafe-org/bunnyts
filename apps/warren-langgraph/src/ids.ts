/** A stable UUID for a name, so retries of the same request reuse the same id. */
export function uuidFor(name: string): string {
  const h = new Bun.CryptoHasher("sha256").update(name).digest("hex")
  const variant = ((Number.parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`
}
