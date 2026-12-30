/** Asks GitHub whose token this is. The one place a GitHub token is ever used. */
import { WarrenError } from "./errors.ts"

export interface GithubAccount {
  readonly login: string
  /** GitHub's numeric id. It survives a renamed login. */
  readonly id: number
}

/** Resolves to the account, or to null when GitHub does not accept the token. */
export type GithubVerifier = (token: string) => Promise<GithubAccount | null>

const TIMEOUT_MS = 5000
/** GitHub logins: letters, digits and single hyphens; apps end in `[bot]`. */
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?(?:\[bot\])?$/

function unavailable(): WarrenError {
  return new WarrenError(502, "github_unavailable", "GitHub could not be asked; try again")
}

/**
 * `apiUrl` is fixed at start, never taken from a request, so a caller cannot point
 * the check at a server of their own. Redirects are refused for the same reason: the
 * token must not follow one to another host.
 */
export function createGithubVerifier(apiUrl: string): GithubVerifier {
  const endpoint = `${apiUrl.replace(/\/+$/, "")}/user`
  return async (token) => {
    let res: Response
    try {
      res = await fetch(endpoint, {
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          "user-agent": "bunny-warren",
        },
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      // The cause may quote the request; it is not passed on.
      throw unavailable()
    }
    if (res.status === 401 || res.status === 403) return null
    if (!res.ok) throw unavailable()
    let account: unknown
    try {
      account = await res.json()
    } catch {
      throw unavailable()
    }
    const { login, id } = (account ?? {}) as { login?: unknown; id?: unknown }
    if (
      typeof login !== "string" ||
      !LOGIN.test(login) ||
      typeof id !== "number" ||
      !Number.isSafeInteger(id) ||
      id < 1
    ) {
      throw unavailable()
    }
    return { login, id }
  }
}
