/**
 * The API as a program that the desktop app starts, in `src-tauri/src/sidecar.rs`.
 *
 * - It listens on 127.0.0.1, on a port the system picks, and prints `{"port":…}` first.
 * - The first line of stdin is the token. Arguments and variables are visible to other programs.
 * - When stdin ends, the app has closed or crashed. This works on Windows too, which has no SIGTERM.
 */

import { join } from "node:path"
import { createApi } from "./api.ts"
import { openStore } from "./store.ts"

const [dataDir] = process.argv.slice(2)
if (!dataDir) throw new Error("usage: sidecar <data directory>")

const input = Bun.stdin.stream().pipeThrough(new TextDecoderStream()).getReader()

let received = ""
while (!received.includes("\n")) {
  const { done, value } = await input.read()
  if (done) process.exit(1)
  received += value
}

const store = openStore(join(dataDir, "notes.sqlite"))
const app = createApi({ token: received.slice(0, received.indexOf("\n")), store })
app.listen({ hostname: "127.0.0.1", port: 0, banner: false })
console.log(JSON.stringify({ port: app.server?.port }))

while (!(await input.read()).done);

await app.close(true, 3_000)
store.close()
process.exit(0)
