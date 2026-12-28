/**
 * Form bodies, URL-encoded and multipart: the field cap, prototype keys, repeated keys, and the
 * plain object a body schema receives. Adapted from upstream commit 9b5cfac (`docs/upstream.md`).
 */

import { describe, expect, test } from "bun:test"
import { Bunny, DEFAULT_MAX_FORM_FIELDS, formDataToObject, parseBodyAuto } from "../index.ts"

const URLENCODED = "application/x-www-form-urlencoded"

const echo = () => new Bunny().post("/form", ({ body }) => ({ body })).build()

const post = (body: BodyInit, type?: string): Request =>
  new Request("http://local/form", {
    method: "POST",
    ...(type !== undefined && { headers: { "content-type": type } }),
    body,
  })

const code = async (res: Response): Promise<string> =>
  ((await res.json()) as { error: { code: string } }).error.code

const fields = (count: number): string =>
  Array.from({ length: count }, (_, i) => `f${i}=1`).join("&")

describe("URL-encoded bodies", () => {
  test("a repeated key becomes an array, in the order sent", async () => {
    const res = await echo().fetch(post("tag=a&name=Ada&tag=b&tag=c", URLENCODED))
    expect(await res.json()).toEqual({ body: { tag: ["a", "b", "c"], name: "Ada" } })
  })

  test("a prototype key is refused, not dropped", async () => {
    for (const key of ["__proto__", "constructor", "prototype"]) {
      const res = await echo().fetch(post(`name=Ada&${key}=x`, URLENCODED))
      expect(res.status, key).toBe(400)
      expect(await code(res)).toBe("prototype_pollution_rejected")
    }
  })

  test("rejectProtoKeys: false drops the key, as before", async () => {
    const api = new Bunny({ security: { rejectProtoKeys: false } })
      .post("/form", ({ body }) => ({ body }))
      .build()
    const res = await api.fetch(post("name=Ada&__proto__=x", URLENCODED))
    expect(await res.json()).toEqual({ body: { name: "Ada" } })
  })

  test("more than the field limit is refused", async () => {
    const api = echo()
    const within = await api.fetch(post(fields(DEFAULT_MAX_FORM_FIELDS), URLENCODED))
    expect(within.status).toBe(200)
    const over = await api.fetch(post(fields(DEFAULT_MAX_FORM_FIELDS + 1), URLENCODED))
    expect(over.status).toBe(400)
    expect(await code(over)).toBe("too_many_form_fields")
  })
})

describe("multipart bodies", () => {
  const form = (entries: readonly (readonly [string, string | Blob])[]): FormData => {
    const data = new FormData()
    for (const [key, value] of entries) data.append(key, value)
    return data
  }

  test("without a schema the handler still gets a FormData", async () => {
    const api = new Bunny()
      .post("/form", ({ body }) => ({
        isFormData: body instanceof FormData,
        tags: (body as FormData).getAll("tag"),
      }))
      .build()
    const res = await api.fetch(
      post(
        form([
          ["tag", "a"],
          ["tag", "b"],
        ]),
      ),
    )
    expect(await res.json()).toEqual({ isFormData: true, tags: ["a", "b"] })
  })

  test("more than the field limit is refused, with or without a schema", async () => {
    const tooMany = () =>
      form(Array.from({ length: DEFAULT_MAX_FORM_FIELDS + 1 }, (_, i) => [`f${i}`, "1"] as const))
    const plain = await echo().fetch(post(tooMany()))
    expect(plain.status).toBe(400)
    expect(await code(plain)).toBe("too_many_form_fields")

    const anything = {
      "~standard": {
        version: 1 as const,
        vendor: "test",
        validate: (value: unknown) => ({ value }),
      },
    }
    const validated = new Bunny().post("/form", { body: anything }, () => ({ ok: true })).build()
    const res = await validated.fetch(post(tooMany()))
    expect(res.status).toBe(400)
    expect(await code(res)).toBe("too_many_form_fields")
  })

  test("a body schema validates a plain object with the files in it", async () => {
    let received: unknown
    const Upload = {
      "~standard": {
        version: 1 as const,
        vendor: "test",
        validate(value: unknown) {
          received = value
          return { value: value as { title: string; file: File; tag: string[] } }
        },
      },
    }
    const api = new Bunny()
      .post("/form", { body: Upload }, async ({ body }) => ({
        title: body.title,
        tag: body.tag,
        file: await body.file.text(),
      }))
      .build()
    const res = await api.fetch(
      post(
        form([
          ["title", "Notes"],
          ["tag", "a"],
          ["tag", "b"],
          ["file", new File(["hello"], "hello.txt", { type: "text/plain" })],
        ]),
      ),
    )
    expect(await res.json()).toEqual({ title: "Notes", tag: ["a", "b"], file: "hello" })
    expect(received).not.toBeInstanceOf(FormData)
    expect(Object.getPrototypeOf(received)).toBe(Object.prototype)
  })

  test("a prototype key is refused when a schema reads the fields", async () => {
    const anything = {
      "~standard": {
        version: 1 as const,
        vendor: "test",
        validate: (value: unknown) => ({ value }),
      },
    }
    const api = new Bunny().post("/form", { body: anything }, () => ({ ok: true })).build()
    const res = await api.fetch(
      post(
        form([
          ["name", "Ada"],
          ["__proto__", "x"],
        ]),
      ),
    )
    expect(res.status).toBe(400)
    expect(await code(res)).toBe("prototype_pollution_rejected")
  })
})

describe("content types", () => {
  test("only the media type decides, not a prefix of it", async () => {
    const lookalike = await parseBodyAuto(post("a=1", "application/x-www-form-urlencoded-x"))
    expect(lookalike).toBeInstanceOf(ArrayBuffer)
    const real = await parseBodyAuto(
      post("a=1", "Application/X-WWW-Form-Urlencoded; charset=utf-8"),
    )
    expect(real).toEqual({ a: "1" })
  })
})

describe("formDataToObject()", () => {
  test("single keys are values, repeated keys are arrays", () => {
    const data = new FormData()
    data.append("name", "Ada")
    data.append("tag", "a")
    data.append("tag", "b")
    expect(formDataToObject(data)).toEqual({ name: "Ada", tag: ["a", "b"] })
  })

  test("refuses prototype keys and too many fields, and checks its own options", () => {
    const polluted = new FormData()
    polluted.append("constructor", "x")
    expect(() => formDataToObject(polluted)).toThrow('Forbidden key "constructor"')
    expect(formDataToObject(polluted, { rejectProtoKeys: false })).toEqual({})

    const two = new FormData()
    two.append("a", "1")
    two.append("b", "2")
    expect(() => formDataToObject(two, { maxFields: 1 })).toThrow("1-field limit")
    expect(() => formDataToObject(two, { maxFields: -1 })).toThrow(RangeError)
  })

  test("an own key named like an Object method is kept as data", () => {
    const data = new FormData()
    data.append("toString", "x")
    data.append("hasOwnProperty", "y")
    expect(formDataToObject(data)).toEqual({ toString: "x", hasOwnProperty: "y" })
  })
})
