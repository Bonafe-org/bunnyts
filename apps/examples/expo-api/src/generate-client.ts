/** Writes the typed client the Expo app uses, from this API's routes. */

import { join } from "node:path"
import { generateClient } from "@bunnyts/client/codegen"
import { toClientManifest } from "@bunnyts/core"
import { buildApp } from "./app.ts"

export const CLIENT_DIR: string = join(import.meta.dir, "../../expo/src/api")

export function generated(): { runtime: string; declaration: string } {
  return generateClient({ manifest: toClientManifest(buildApp()) })
}

if (import.meta.main) {
  const { runtime, declaration } = generated()
  await Bun.write(join(CLIENT_DIR, "client.js"), runtime)
  await Bun.write(join(CLIENT_DIR, "client.d.ts"), declaration)
  console.log(`wrote ${CLIENT_DIR}`)
}
