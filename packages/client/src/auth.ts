/**
 * Adds a bearer token to every request and renews it once when the server refuses it.
 *
 * It stores nothing: `getToken` and `refresh` are yours, so the tokens can live wherever
 * the platform keeps secrets (the Keychain or Keystore on a phone, memory in a browser).
 */

import type { Transport, TransportRequest, TransportResponse } from "./types.ts"

export interface AuthTransportConfig {
  /** The current access token, or `null` when signed out. Called for every request. */
  readonly getToken: () => string | null | Promise<string | null>
  /**
   * Gets a new access token after a `401`, stores it, and returns it. Return `null` when
   * the session can't be renewed, which signs the user out. Throw for a failure that may
   * pass, such as no network: the request fails and the user stays signed in.
   *
   * Requests that are refused together share one call.
   */
  readonly refresh: () => Promise<string | null>
  /** Called once when `refresh` returns `null`. Clear the stored tokens and show sign-in. */
  readonly onSignOut?: () => void | Promise<void>
}

const withToken = (input: TransportRequest, token: string | null): TransportRequest =>
  token === null
    ? input
    : { ...input, headers: { ...input.headers, authorization: `Bearer ${token}` } }

/**
 * ```ts
 * const transport = authTransport(fetchTransport({ baseUrl }), {
 *   getToken: () => tokens.access,
 *   refresh: async () => (tokens.access = await renew(tokens.refresh)),
 *   onSignOut: () => tokens.clear(),
 * })
 * ```
 */
export function authTransport(inner: Transport, config: AuthTransportConfig): Transport {
  let renewing: Promise<string | null> | undefined
  // The token whose session ended, so requests still in flight with it don't sign out again.
  let ended: string | undefined

  const renew = (sent: string): Promise<string | null> => {
    renewing ??= (async () => {
      try {
        const token = await config.refresh()
        if (token === null) {
          ended = sent
          await config.onSignOut?.()
        }
        return token
      } finally {
        renewing = undefined
      }
    })()
    return renewing
  }

  return {
    async request(input: TransportRequest): Promise<TransportResponse> {
      const sent = await config.getToken()
      const first = await inner.request(withToken(input, sent))
      // Signed out, or a body that was consumed and can't be sent again.
      if (first.status !== 401 || sent === null || sent === ended || isStream(input.body)) {
        return first
      }

      // Another request may have renewed the token while this one was in flight.
      const current = await config.getToken()
      const token = current !== null && current !== sent ? current : await renew(sent)
      if (token === null) return first
      return inner.request(withToken(input, token))
    },
  }
}

const isStream = (body: unknown): boolean =>
  typeof ReadableStream !== "undefined" && body instanceof ReadableStream
