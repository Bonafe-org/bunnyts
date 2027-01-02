/**
 * The words of the connection form, in English. A host page in another language passes
 * its own to `WarrenPanel`. The live view itself is in English only.
 */
import { ApiError } from "bunny-warren-watch/api"
import type { AddressProblem } from "./client.ts"

export interface ConnectCopy {
  readonly title: string
  readonly description: string
  readonly address: string
  readonly addressHint: string
  readonly project: string
  readonly token: string
  readonly tokenHint: string
  readonly connect: string
  /** A project id or a token was left out. */
  readonly incomplete: string
  /** Why an address cannot be used. `invalid` carries `{url}`, an address that can. */
  readonly addressProblems: Readonly<Record<AddressProblem, string>>
  readonly refusals: {
    readonly token: string
    readonly github: string
    readonly forbidden: string
    readonly notFound: string
    readonly tooMany: string
    /** `{seconds}` */
    readonly tooManyFor: string
    /** `{status}` */
    readonly other: string
    readonly unreachable: string
  }
}

export const CONNECT_COPY: ConnectCopy = {
  title: "Connect to a Warren",
  description:
    "The token stays in this tab's memory. It is not saved, and it is sent only to the address below.",
  address: "Warren address",
  addressHint: "This machine over http, anything else over https.",
  project: "Project id",
  token: "Token",
  tokenHint:
    "A reader's token is enough to watch. Approving and sending messages need a person's token with write access.",
  connect: "Connect",
  incomplete: "A project id and a token are needed.",
  addressProblems: {
    invalid: "Address: not an address such as {url}.",
    credentials: "Address: the address must not carry credentials.",
    query: "Address: the address must not carry a query or a fragment.",
    insecure: "Address: a Warren on another machine must be reached over https.",
  },
  refusals: {
    token: "The token was refused.",
    github:
      "This Warren asks for a GitHub account first. With this token and a GitHub token in the environment, run: bun run github:link (in apps/warren).",
    forbidden: "This token is not allowed to do that here.",
    notFound: "Not found. Check the project id.",
    tooMany: "Too many requests. Try again shortly.",
    tooManyFor: "Too many requests. Try again in {seconds} s.",
    other: "Warren answered {status}.",
    unreachable:
      "Cannot reach Warren. Is it running, and is this page's origin in WARREN_CORS_ORIGINS?",
  },
}

/** Why a connection failed, without repeating anything Warren sent back. */
export function connectRefusal(err: unknown, copy: ConnectCopy = CONNECT_COPY): string {
  const say = copy.refusals
  if (!(err instanceof ApiError)) return say.unreachable
  if (err.status === 401) return say.token
  if (err.status === 403) {
    return err.code === "github_identity_required" ? say.github : say.forbidden
  }
  if (err.status === 404) return say.notFound
  if (err.status === 429) {
    return err.retryAfterSeconds === undefined
      ? say.tooMany
      : say.tooManyFor.replace("{seconds}", String(err.retryAfterSeconds))
  }
  return say.other.replace("{status}", String(err.status))
}
