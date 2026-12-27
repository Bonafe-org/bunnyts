/** Writes the method and path of each route for the UI. Run it after changing `src/api.ts`. */

import { toRouteTable } from "@bunnyts/client"
import { createRouter } from "../src/api.ts"
import { openStore } from "../src/store.ts"

const file = new URL("../ui/routes.json", import.meta.url)
const table = toRouteTable(createRouter(openStore(":memory:")))
await Bun.write(file, `${JSON.stringify(table, null, 2)}\n`)
