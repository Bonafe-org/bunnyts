/**
 * Ported from upstream ca45757 (e): `validateResponses()` checks an error body the handler
 * returns against the schema the route declares in `throws`, as it does a success body
 * against `responses`. Also: no module in core builds a collection when it is loaded.
 */
import { describe, expect, spyOn, test } from "bun:test"
import { Glob } from "bun"
import { bunny, conflict, notFound, ok, validateResponses } from "../index.ts"

/** An object schema that keeps only `keys`, each a string, as Zod's `z.object()` does. */
function only(...keys: string[]) {
  return {
    "~standard": {
      version: 1 as const,
      vendor: "test",
      validate(input: unknown) {
        const kept: Record<string, string> = {}
        for (const key of keys) {
          const value = (input as Record<string, unknown> | null)?.[key]
          if (typeof value !== "string")
            return { issues: [{ message: "expected a string", path: [key] }] }
          kept[key] = value
        }
        return { value: kept }
      },
    },
  }
}

const get = async (app: { fetch(req: Request): Response | Promise<Response> }, path: string) => {
  const res = await app.fetch(new Request(`http://localhost${path}`))
  return { status: res.status, body: (await res.json()) as unknown }
}

describe("validateResponses() and error bodies declared in throws", () => {
  test("an undeclared field in a declared error body is not sent", async () => {
    const app = bunny()
      .plugin(validateResponses())
      .get("/only-throws", { throws: { 404: only("code") } }, () =>
        notFound({ code: "no_such_user", internalId: "row-91" }),
      )
      .get("/both", { responses: { 200: only("name") }, throws: { 404: only("code") } }, () =>
        notFound({ code: "no_such_user", internalId: "row-91" }),
      )
      .build()
    for (const path of ["/only-throws", "/both"]) {
      expect(await get(app, path)).toEqual({ status: 404, body: { code: "no_such_user" } })
    }
  })

  test("a success body is still checked on a route that also declares throws", async () => {
    const app = bunny()
      .plugin(validateResponses())
      .get("/user", { responses: { 200: only("name") }, throws: { 404: only("code") } }, () =>
        ok({ name: "Ada", passwordHash: "x" }),
      )
      .build()
    expect(await get(app, "/user")).toEqual({ status: 200, body: { name: "Ada" } })
  })

  test("an error body that does not fit its schema fails closed", async () => {
    const errors = spyOn(console, "error").mockImplementation(() => {})
    try {
      const app = bunny()
        .plugin(validateResponses())
        .get("/user", { throws: { 404: only("code") } }, () =>
          notFound({ reason: "row-91 missing" }),
        )
        .build()
      const { status, body } = await get(app, "/user")
      expect(status).toBe(500)
      expect(JSON.stringify(body)).not.toContain("row-91")
    } finally {
      errors.mockRestore()
    }
  })

  test("a status with no schema passes through, and responses wins over throws", async () => {
    const app = bunny()
      .plugin(validateResponses())
      .get("/undeclared", { throws: { 404: only("code") } }, () =>
        conflict({ code: "taken", detail: "kept" }),
      )
      .get("/same-status", { responses: { 404: only("a") }, throws: { 404: only("b") } }, () =>
        notFound({ a: "from responses", b: "from throws" }),
      )
      .build()
    expect(await get(app, "/undeclared")).toEqual({
      status: 409,
      body: { code: "taken", detail: "kept" },
    })
    expect(await get(app, "/same-status")).toEqual({ status: 404, body: { a: "from responses" } })
  })
})

describe("modules in core", () => {
  test("build no Map, Set, WeakMap or WeakSet when they are loaded", async () => {
    const eager = /^(?:export )?(?:const|let) \w+[^=\n]*= *new (?:Weak)?(?:Map|Set)\b/m
    const offenders: string[] = []
    const root = `${import.meta.dir}/..`
    for await (const file of new Glob("**/*.ts").scan(root)) {
      if (file.includes("__tests__")) continue
      if (eager.test(await Bun.file(`${root}/${file}`).text()))
        offenders.push(file.replaceAll("\\", "/"))
    }
    expect(offenders).toEqual([])
  })
})
