/**
 * Prints a new random token and its sha256, for WARREN_BOOTSTRAP_TOKEN_SHA256.
 * Warren only ever sees the hash, so it cannot tell a random token from a chosen one:
 * generate it here rather than inventing it. The token is shown once and not stored.
 */
import { generateToken, hashToken } from "../auth.ts"

const token = generateToken()
console.log(`token (give to the administrator, keep out of files): ${token}`)
console.log(`WARREN_BOOTSTRAP_TOKEN_SHA256=${hashToken(token)}`)
