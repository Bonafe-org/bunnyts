/** The API client for Server Components: straight to the API, as the current visitor. */

import { createTypedClient, fetchTransport } from "@bunnyts/client"
import { cookies, headers } from "next/headers"
import type { router } from "../../../src/router.ts"
import { apiUrl } from "../env.ts"
import routes from "./routes.json"

export const api = createTypedClient<typeof router>(
  fetchTransport({
    baseUrl: apiUrl,
    // Read on each request: one visitor's cookie must never reach another's.
    headers: async () => ({
      cookie: (await cookies()).toString(),
      "x-request-id": (await headers()).get("x-request-id") ?? crypto.randomUUID(),
    }),
  }),
  routes,
)
