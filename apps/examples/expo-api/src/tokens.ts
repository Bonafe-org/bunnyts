/**
 * Access and refresh tokens for the example, kept in memory.
 *
 * Both are random and opaque: the server looks them up, so signing out takes effect at once.
 * A refresh token works once. Using one a second time means it was copied, so the whole
 * session ends.
 */

const hex = (bytes: number): string => crypto.getRandomValues(new Uint8Array(bytes)).toHex()

export interface TokenPair {
  readonly access: string
  readonly refresh: string
  /** Seconds until the access token expires. */
  readonly expiresIn: number
}

interface Session {
  readonly user: string
  access: string
  accessExpires: number
  refresh: string
  /** Refresh tokens this session has already used. */
  readonly spent: Set<string>
}

export interface TokenStore {
  signIn(user: string): TokenPair
  /** The user an access token belongs to, or `null`. */
  verify(access: string): string | null
  /** A new pair for a refresh token, or `null` when it is unknown, spent, or signed out. */
  rotate(refresh: string): TokenPair | null
  signOut(access: string): void
}

export function tokenStore(options: { readonly accessTtlMs?: number } = {}): TokenStore {
  const ttl = options.accessTtlMs ?? 5 * 60_000
  const sessions = new Set<Session>()

  const issue = (session: Session): TokenPair => {
    session.access = hex(32)
    session.accessExpires = Date.now() + ttl
    session.refresh = hex(32)
    return { access: session.access, refresh: session.refresh, expiresIn: Math.round(ttl / 1000) }
  }
  const find = (match: (session: Session) => boolean): Session | undefined => {
    for (const session of sessions) if (match(session)) return session
    return undefined
  }

  return {
    signIn(user) {
      const session: Session = { user, access: "", accessExpires: 0, refresh: "", spent: new Set() }
      sessions.add(session)
      return issue(session)
    },
    verify(access) {
      const session = find((each) => each.access === access)
      return session && session.accessExpires > Date.now() ? session.user : null
    },
    rotate(refresh) {
      const reused = find((each) => each.spent.has(refresh))
      if (reused) {
        sessions.delete(reused)
        return null
      }
      const session = find((each) => each.refresh === refresh)
      if (!session) return null
      session.spent.add(refresh)
      return issue(session)
    },
    signOut(access) {
      const session = find((each) => each.access === access)
      if (session) sessions.delete(session)
    },
  }
}
