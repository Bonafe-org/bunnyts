import { describe, expect, test } from "bun:test"
import { avatarUrl, commitsUrl, profileUrl } from "../src/github.ts"

const octocat = { login: "octocat", id: 583231 }

describe("addresses on GitHub", () => {
  test("the picture comes from the numeric id, on GitHub's avatar host only", () => {
    expect(avatarUrl(octocat)).toBe("https://avatars.githubusercontent.com/u/583231?s=64&v=4")
    expect(avatarUrl(null)).toBeNull()
    for (const id of [0, -1, 1.5, Number.NaN, 2 ** 60]) {
      expect(avatarUrl({ login: "x", id })).toBeNull()
    }
    // A value that is not a number cannot become part of the address.
    const sneaky = { login: "x", id: "1/../../evil" as unknown as number }
    expect(avatarUrl(sneaky)).toBeNull()
  })

  test("a login or repository that could change the address gives no link", () => {
    expect(profileUrl(octocat)).toBe("https://github.com/octocat")
    expect(commitsUrl("octo/app", octocat)).toBe(
      "https://github.com/octo/app/commits?author=octocat",
    )
    expect(commitsUrl(null, octocat)).toBeNull()
    expect(commitsUrl("octo/app", null)).toBeNull()
    for (const login of ["", "a/b", "evil.example", "a b", "x?y", "javascript:alert(1)", "-a"]) {
      expect(profileUrl({ login, id: 1 })).toBeNull()
      expect(commitsUrl("octo/app", { login, id: 1 })).toBeNull()
    }
    for (const repository of [
      "octo",
      "octo/app/extra",
      "//evil.example/x",
      "octo/..",
      "octo/.",
      "octo/app?tab=x",
      "octo/app#x",
      "https://evil.example/a/b",
    ]) {
      expect(commitsUrl(repository, octocat)).toBeNull()
    }
  })
})
