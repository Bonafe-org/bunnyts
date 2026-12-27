/** Writes the method and path of each route for the web client. Run it after changing `router.ts`. */

import { toRouteTable } from "@bunnyts/client"
import { router } from "../src/router.ts"

const file = new URL("../web/lib/api/routes.json", import.meta.url)
await Bun.write(file, `${JSON.stringify(toRouteTable(router), null, 2)}\n`)
