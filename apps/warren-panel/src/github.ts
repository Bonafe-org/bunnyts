/**
 * Addresses on GitHub for an account Warren reported. Each is built only from a value
 * that has the shape GitHub gives it, so nothing a server sent can pick the host or
 * add to the path.
 */
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/
const REPOSITORY = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9._-]{1,100}$/

export interface GithubAccount {
  readonly login: string
  readonly id: number
}

/** The account's picture, by its numeric id, so a renamed login still resolves. */
export function avatarUrl(account: GithubAccount | null, size = 64): string | null {
  if (account === null || !Number.isSafeInteger(account.id) || account.id < 1) return null
  return `https://avatars.githubusercontent.com/u/${account.id}?s=${size}&v=4`
}

/** App accounts (`name[bot]`) have no profile page under that name. */
export function profileUrl(account: GithubAccount | null): string | null {
  if (account === null || !LOGIN.test(account.login)) return null
  return `https://github.com/${account.login}`
}

/** The account's commits in the project's repository. */
export function commitsUrl(
  repository: string | null,
  account: GithubAccount | null,
): string | null {
  if (repository === null || !REPOSITORY.test(repository)) return null
  if (repository.endsWith("/.") || repository.endsWith("/..")) return null
  if (account === null || !LOGIN.test(account.login)) return null
  return `https://github.com/${repository}/commits?author=${account.login}`
}
