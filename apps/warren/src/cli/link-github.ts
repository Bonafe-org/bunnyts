/**
 * Links the actor of WARREN_TOKEN to the GitHub account of GITHUB_TOKEN (ADR 0027).
 * The GitHub token is sent to Warren once, which asks GitHub whose it is and keeps only
 * the login and id. A token with no permissions is enough. Nothing secret is printed.
 */
import { assertTokenSafeUrl } from "../workers/client.ts"

const url = (process.env["WARREN_URL"] ?? "http://127.0.0.1:7500").replace(/\/+$/, "")
const warrenToken = process.env["WARREN_TOKEN"]
const githubToken = process.env["GITHUB_TOKEN"] ?? process.env["GH_TOKEN"]

function stop(message: string): never {
  console.error(message)
  process.exit(1)
}

if (warrenToken === undefined || warrenToken === "") stop("WARREN_TOKEN is not set")
if (githubToken === undefined || githubToken === "") stop("GITHUB_TOKEN is not set")
// Both tokens travel to this address: this machine or TLS only.
assertTokenSafeUrl(url)

async function call(method: string, path: string, body?: unknown): Promise<any> {
  const res = await fetch(`${url}${path}`, {
    method,
    headers: { authorization: `Bearer ${warrenToken}` },
    redirect: "error",
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  const json: any = await res.json().catch(() => null)
  if (!res.ok) stop(`Warren answered ${res.status}: ${json?.error?.code ?? "no detail"}`)
  return json
}

const me = (await call("GET", "/v1/me")).actor
const linked = (await call("POST", `/v1/actors/${me.id}/github`, { token: githubToken })).github
console.log(`${me.name} (${me.kind}) is linked to GitHub account ${linked.login}`)
