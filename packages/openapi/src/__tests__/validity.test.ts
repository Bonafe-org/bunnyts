import { describe, expect, test } from "bun:test"
import { Bunny, type StandardSchemaV1, route } from "@bunnyts/core"
import { generate } from "../index.ts"

const schema = (
  accepts: (value: unknown) => boolean | Promise<boolean>,
): StandardSchemaV1<unknown, unknown> => ({
  "~standard": {
    version: 1,
    vendor: "test",
    validate: (value) => {
      const done = (valid: boolean) => (valid ? { value } : { issues: [{ message: "no" }] })
      const valid = accepts(value)
      return typeof valid === "boolean" ? done(valid) : valid.then(done)
    },
  },
})

describe("path parameters", () => {
  test("always have a schema, which OpenAPI requires", () => {
    const app = new Bunny()
      .get("/items/:id/parts/:part", () => "ok")
      .get("/typed/:id", { params: schema(() => true) }, () => "ok")
      .build()
    const doc = generate(app)
    expect(doc.paths["/items/{id}/parts/{part}"]!.get!.parameters).toEqual([
      { name: "id", in: "path", required: true, schema: { type: "string" } },
      { name: "part", in: "path", required: true, schema: { type: "string" } },
    ])
    expect(doc.paths["/typed/{id}"]!.get!.parameters![0]!.schema).toEqual({ type: "string" })
  })
})

describe("request bodies", () => {
  const required = (body: StandardSchemaV1<unknown, unknown>) => {
    const doc = generate(new Bunny().post("/", { body }, () => "ok").build())
    return doc.paths["/"]!.post!.requestBody!.required
  }

  test("are required unless validation accepts none", () => {
    expect(required(schema((v) => v !== undefined))).toBe(true)
    expect(required(schema(() => true))).toBeUndefined()
    expect(required(schema(async () => true))).toBe(true)
    const throws = () => {
      throw new Error("can't read undefined")
    }
    expect(required(schema(throws))).toBe(true)
  })
})

describe("wildcard paths", () => {
  test("become path parameters, since OpenAPI has no `*`", () => {
    const doc = generate(
      new Bunny()
        .get("/files/*", () => "ok")
        .get("/users/:id/files/*", () => "ok")
        .get("/taken/:wildcard/*", () => "ok")
        .build(),
    )
    const text = { type: "string" }
    expect(Object.keys(doc.paths)).toEqual([
      "/files/{wildcard}",
      "/users/{id}/files/{wildcard}",
      "/taken/{wildcard}/{wildcard2}",
    ])
    expect(doc.paths["/files/{wildcard}"]!.get!.parameters).toEqual([
      { name: "wildcard", in: "path", required: true, schema: text },
    ])
    expect(doc.paths["/taken/{wildcard}/{wildcard2}"]!.get!.parameters).toEqual([
      { name: "wildcard", in: "path", required: true, schema: text },
      { name: "wildcard2", in: "path", required: true, schema: text },
    ])
  })
})

describe("responses that have no body", () => {
  test("204 and 304 declare no content", () => {
    const any = schema(() => true)
    const doc = generate(
      new Bunny()
        .use(
          route
            .delete("/items/:id")
            .responses({ 200: any, 204: any, 304: any })
            .handle(() => ({ ok: true })),
        )
        .build(),
    )
    const { responses } = doc.paths["/items/{id}"]!.delete!
    expect(responses["200"]!.content).toBeDefined()
    expect(responses["204"]).toEqual({ description: "success" })
    expect(responses["304"]).toEqual({ description: "success" })
  })
})
