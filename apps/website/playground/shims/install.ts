/**
 * Puts the stand-ins on the worker's global scope. Imported first by the worker so that it
 * runs before any module of core is evaluated.
 */
import { bunShim } from "./bun"

const scope = globalThis as unknown as Record<string, unknown>

// The tests load this bundle in a Bun worker, where the real `Bun` cannot be replaced.
scope.Bun ??= bunShim

// Core reads `process.env` for a few opt-in switches; none is set here.
scope.process ??= { env: {}, on() {}, exit() {} }

// `timingSafeEqualStr()` in core: `Buffer.from(string)` for the bytes, then a constant-time
// comparison. A worker has neither.
scope.Buffer ??= { from: (text: string) => new TextEncoder().encode(text) }

const webCrypto = globalThis.crypto as unknown as {
  timingSafeEqual?: (a: Uint8Array, b: Uint8Array) => boolean
}
webCrypto.timingSafeEqual ??= (a, b) => {
  if (a.byteLength !== b.byteLength) throw new RangeError("Inputs must have the same byte length")
  let difference = 0
  for (let index = 0; index < a.byteLength; index++) difference |= a[index]! ^ b[index]!
  return difference === 0
}
