/**
 * The signed-in session: where the tokens are kept, and a client that sends and renews them.
 *
 * Nothing here is specific to a platform. The app passes in its storage and `fetch`.
 */

import { type Transport, authTransport, fetchTransport } from "@bunnyts/client"
import { type Client, build } from "./api/client"

/** Where tokens are kept. On a phone this must be the Keychain or Keystore, never plain storage. */
export interface TokenStorage {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

export interface SessionOptions {
  readonly baseUrl: string
  readonly storage: TokenStorage
  readonly fetch?: typeof fetch
  /** Called when the session ends by itself, because it could not be renewed. */
  readonly onSignedOut?: () => void
}

export interface Session {
  /** Calls the API as the signed-in user. */
  readonly api: Client
  readonly transport: Transport
  /** Reads the stored tokens. Call it once when the app starts. */
  restore(): Promise<boolean>
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  /** The current access token, for requests the client doesn't make, such as a stream. */
  accessToken(): string | null
}

export const ACCESS_KEY = "bunny.access"
export const REFRESH_KEY = "bunny.refresh"

export function createSession(options: SessionOptions): Session {
  const { baseUrl, storage } = options
  const plain = fetchTransport({ baseUrl, ...(options.fetch && { fetch: options.fetch }) })
  // Signing in and renewing don't send the access token.
  const open = build({ transport: plain })
  let access: string | null = null
  let refresh: string | null = null

  const keep = async (pair: { access: string; refresh: string }): Promise<void> => {
    access = pair.access
    refresh = pair.refresh
    await storage.set(ACCESS_KEY, pair.access)
    await storage.set(REFRESH_KEY, pair.refresh)
  }
  const forget = async (): Promise<void> => {
    access = null
    refresh = null
    await storage.remove(ACCESS_KEY)
    await storage.remove(REFRESH_KEY)
  }

  const transport = authTransport(plain, {
    getToken: () => access,
    refresh: async () => {
      if (refresh === null) return null
      try {
        const pair = await open.auth.refresh({ body: { refresh } })
        await keep(pair)
        return pair.access
      } catch (error) {
        // The server refused the refresh token: the session is over. Anything else, such
        // as no network, may pass, so the user stays signed in.
        if ((error as { status?: number }).status === 401) return null
        throw error
      }
    },
    onSignOut: async () => {
      await forget()
      options.onSignedOut?.()
    },
  })
  const api = build({ transport })

  return {
    api,
    transport,
    async restore() {
      access = await storage.get(ACCESS_KEY)
      refresh = await storage.get(REFRESH_KEY)
      return refresh !== null
    },
    async signIn(email, password) {
      await keep(await open.auth.login({ body: { email, password } }))
    },
    async signOut() {
      // Signing out works offline too: the tokens are dropped whatever the server says.
      await api.auth.logout().catch(() => {})
      await forget()
    },
    accessToken: () => access,
  }
}
