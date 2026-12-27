import { describe, expect, test } from "bun:test"
import { ok, toClientManifest } from "@bunnyts/core"
import { generate as generateOpenAPI } from "@bunnyts/openapi"
import { Effect, Schema } from "effect"
import {
  TaggedHttpError,
  bunnyEffect,
  effectRoute,
  effectSchemaConverter,
  projectErrors,
} from "../index.ts"

class UserNotFound extends TaggedHttpError("UserNotFound", {
  status: 404,
  code: "user_not_found",
})<{ readonly id: string }> {}

class TeamNotFound extends TaggedHttpError("TeamNotFound", { status: 404 }) {}

class Forbidden extends TaggedHttpError("Forbidden", { status: 403, code: "forbidden" }) {}

type Json = Record<string, unknown>

interface ErrorResponse {
  readonly content: { readonly "application/json": { readonly schema: Json } }
}

function errorResponses(
  app: Parameters<typeof generateOpenAPI>[0],
  path: string,
): Record<string, ErrorResponse> {
  const doc = generateOpenAPI(app, { converters: [effectSchemaConverter] })
  const operation = (doc.paths as Record<string, { get: { responses: unknown } }>)[path]!.get
  return operation.responses as Record<string, ErrorResponse>
}

/** The `code` values a response schema allows, one per member when it is a union. */
function declaredCodes(response: ErrorResponse): string[] {
  const schema = response.content["application/json"].schema
  const members = (schema.anyOf ?? [schema]) as {
    properties: { error: { properties: { code: { enum: string[] } } } }
  }[]
  return members.flatMap((member) => member.properties.error.properties.code.enum)
}

describe("fails → route contract", () => {
  test("a TaggedHttpError class states its default status and code", () => {
    expect(UserNotFound.contract).toEqual({
      tag: "UserNotFound",
      status: 404,
      code: "user_not_found",
    })
    // No explicit code: the tag in snake_case, as the wire error uses.
    expect(TeamNotFound.contract.code).toBe("team_not_found")
  })

  test("verb routes project `fails` into throws and errors", () => {
    const app = bunnyEffect().get(
      "/users/:id",
      { fails: [UserNotFound, Forbidden] },
      function* ({ params }) {
        if (params.id === "missing") return yield* new UserNotFound({ id: params.id })
        return ok({ id: params.id })
      },
    )

    const route = toClientManifest(app).routes.find((r) => r.path === "/users/:id")
    expect(route?.throws).toEqual([403, 404])
    expect(route?.errors).toEqual(["user_not_found", "forbidden"])
  })

  test("the projected contract matches what the route really answers", async () => {
    const app = bunnyEffect().get("/users/:id", { fails: [UserNotFound] }, function* ({ params }) {
      return yield* new UserNotFound({ id: params.id })
    })

    const res = await app.fetch(new Request("http://local/users/u1"))
    const body = (await res.json()) as { error: { status: number; code: string } }
    expect(res.status).toBe(UserNotFound.contract.status)
    expect(body.error.code).toBe(UserNotFound.contract.code)

    // The declared schema accepts the real body.
    const schema = projectErrors([UserNotFound]).throws[404]!
    const result = await schema["~standard"].validate(body)
    expect(result.issues).toBeUndefined()
  })

  test("OpenAPI describes each declared error, and unions the ones sharing a status", () => {
    const app = bunnyEffect().get(
      "/teams/:id",
      { fails: [UserNotFound, TeamNotFound, Forbidden] },
      () => Effect.succeed(ok({ ok: true })),
    )
    const responses = errorResponses(app.build(), "/teams/{id}")

    expect(declaredCodes(responses["404"]!)).toEqual(["user_not_found", "team_not_found"])
    expect(declaredCodes(responses["403"]!)).toEqual(["forbidden"])

    const forbidden = responses["403"]!.content["application/json"].schema as {
      properties: { error: Json }
    }
    expect(forbidden.properties.error.required).toEqual(["status", "code", "message"])
    // Optional fields are absent on the wire, never null.
    expect((forbidden.properties.error.properties as Json).why).toEqual({ type: "string" })
  })

  test("effectRoute().fails() projects too, and a hand-written entry wins", () => {
    const Custom = Schema.Struct({ reason: Schema.String })
    const route = effectRoute
      .get("/reports/:id")
      .throws({ 404: Custom })
      .fails(UserNotFound, Forbidden)
      .handle(() => Effect.succeed(ok({ ok: true })))

    expect(Object.keys(route.throws ?? {})).toEqual(["403", "404"])
    expect(Object.keys(route.errors ?? {})).toEqual(["user_not_found", "forbidden"])

    const responses = errorResponses(bunnyEffect().use(route).build(), "/reports/{id}")
    expect(responses["404"]!.content["application/json"].schema.properties).toEqual({
      reason: { type: "string" },
    })
    expect(declaredCodes(responses["403"]!)).toEqual(["forbidden"])
  })

  test("a route without `fails` declares nothing", () => {
    const app = bunnyEffect().get("/plain", () => Effect.succeed(ok({ ok: true })))
    const route = toClientManifest(app).routes.find((r) => r.path === "/plain")
    expect(route?.throws).toBeUndefined()
    expect(route?.errors).toBeUndefined()
  })
})
