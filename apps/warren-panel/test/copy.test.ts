import { describe, expect, test } from "bun:test"
import { ApiError } from "bunny-warren-watch/api"
import { warrenBaseUrl } from "../src/client.ts"
import { CONNECT_COPY, type ConnectCopy, connectRefusal } from "../src/copy.ts"
import { refusal } from "../src/ui/format.ts"

const other: ConnectCopy = {
  ...CONNECT_COPY,
  refusals: {
    token: "token",
    github: "github",
    forbidden: "forbidden",
    notFound: "notFound",
    tooMany: "tooMany",
    tooManyFor: "tooManyFor {seconds}",
    other: "other {status}",
    unreachable: "unreachable",
  },
}

describe("the connection form's words", () => {
  test("each refusal has its own sentence, in the host page's words", () => {
    const say = (err: unknown) => connectRefusal(err, other)
    expect(say(new ApiError(401, "x", undefined))).toBe("token")
    expect(say(new ApiError(403, "github_identity_required", undefined))).toBe("github")
    expect(say(new ApiError(403, "forbidden", undefined))).toBe("forbidden")
    expect(say(new ApiError(404, "not_found", undefined))).toBe("notFound")
    expect(say(new ApiError(429, "x", undefined))).toBe("tooMany")
    expect(say(new ApiError(429, "x", 7))).toBe("tooManyFor 7")
    expect(say(new ApiError(500, "x", undefined))).toBe("other 500")
    expect(say(new TypeError("Failed to fetch"))).toBe("unreachable")
  })

  test("the live view keeps its own answers and shares the rest", () => {
    expect(refusal(new ApiError(409, "x", undefined))).toContain("already decided")
    expect(refusal(new ApiError(422, "secret_detected", undefined))).toContain("credential")
    expect(refusal(new ApiError(422, "x", undefined))).toContain("did not accept")
    expect(refusal(new ApiError(401, "x", undefined))).toBe(CONNECT_COPY.refusals.token)
  })

  test("every reason an address is refused has a sentence", () => {
    for (const [address, reason] of [
      ["nonsense", "invalid"],
      ["http://user:pass@127.0.0.1:2999", "credentials"],
      ["http://127.0.0.1:2999?a=1", "query"],
      ["http://192.168.1.10:2999", "insecure"],
    ] as const) {
      const result = warrenBaseUrl(address)
      expect("reason" in result && result.reason).toBe(reason)
      expect(CONNECT_COPY.addressProblems[reason]).toStartWith("Address: ")
    }
  })
})
