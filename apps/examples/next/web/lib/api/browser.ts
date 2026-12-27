/** The API client for the browser: same origin, through the rewrite in `next.config.ts`. */

import { createTypedClient, fetchTransport } from "@bunnyts/client"
import type { router } from "../../../src/router.ts"
import routes from "./routes.json"

/** The API sets this cookie so the page can prove a request came from it. */
function csrfToken(): string {
  return /(?:^|; )csrf=([^;]*)/.exec(document.cookie)?.[1] ?? ""
}

export const api = createTypedClient<typeof router>(
  fetchTransport({ baseUrl: "/api", headers: () => ({ "x-csrf-token": csrfToken() }) }),
  routes,
)
