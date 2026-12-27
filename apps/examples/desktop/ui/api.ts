/** How the UI reaches the API: a server of yours, or the one inside the app. */

import { type BunnyRpcError, createTypedClient, fetchTransport } from "@bunnyts/client"
import { invoke } from "@tauri-apps/api/core"
import type { Router } from "../src/api.ts"
import routes from "./routes.json"

export interface Connection {
  readonly url: string
  readonly token: string
}

/** Set by `build:remote`. Without it, the app starts its own API. */
export const REMOTE_URL: string | undefined = import.meta.env.VITE_API_URL

/** The address and token of the API inside the app. Only our own window can ask for them. */
export const localConnection = (): Promise<Connection> => invoke<Connection>("api")

export const createClient = ({ url, token }: Connection) =>
  createTypedClient<Router>(
    fetchTransport({ baseUrl: url, headers: { authorization: `Bearer ${token}` } }),
    routes,
  )

export type Client = ReturnType<typeof createClient>

/** The API answered with an error, as opposed to not answering. */
export function isApiError(error: unknown): error is BunnyRpcError {
  return typeof error === "object" && error !== null && "status" in error && "code" in error
}

/** Text for the page. A server error's own message is not shown to people. */
export function toMessage(error: unknown): string {
  if (isApiError(error) && error.status < 500) return error.message
  return "Something went wrong. Try again."
}
