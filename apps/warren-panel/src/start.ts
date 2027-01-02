/** `bun run start`: builds the page and serves it on http://127.0.0.1:2998. */
import { buildPanel, DIST_DIR } from "./build.ts"
import { DEFAULT_WARREN_URL } from "./client.ts"
import { DEFAULT_PANEL_PORT, startPanelServer } from "./server.ts"

const port = Number(process.env["WARREN_PANEL_PORT"] ?? DEFAULT_PANEL_PORT)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("WARREN_PANEL_PORT must be a port number")
}
const warrenUrls = (process.env["WARREN_PANEL_WARREN_URLS"] ?? DEFAULT_WARREN_URL)
  .split(",")
  .map((value) => value.trim())
  .filter((value) => value !== "")

await buildPanel()
const server = await startPanelServer({ directory: DIST_DIR, port, warrenUrls })
console.log(`Bunny Warren panel on ${server.url}`)
console.log(`It may call: ${warrenUrls.join(", ")}`)
console.log(`Warren must list this page: WARREN_CORS_ORIGINS=${server.url}`)
