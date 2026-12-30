/** Exercise: validate a body and a query string with Valibot schemas. */
import type { Exercise } from "../types"

const JSON_HEADERS = { "content-type": "application/json" }

const starter = `import { Bunny, created, ok } from "@bunnyts/core"
import * as v from "valibot"

// 1. email is an email address; role is "member" or "admin", "member" when left out.
const createUserBody = v.object({
  email: v.string(),
})

// 2. limit is a whole number from 1 to 100, 20 when left out.
//    A query string is text: convert it with v.pipe(v.unknown(), v.toNumber(), ...).
const listQuery = v.object({})

export default new Bunny()
  .get("/users", { query: listQuery }, ({ query }) => ok({ query, items: [] }))
  .post("/users", { body: createUserBody }, ({ body }) => created({ id: "u_1", ...body }))
`

const solution = `import { Bunny, created, ok } from "@bunnyts/core"
import * as v from "valibot"

const createUserBody = v.object({
  email: v.pipe(v.string(), v.email()),
  role: v.optional(v.picklist(["member", "admin"]), "member"),
})

const limit = v.pipe(v.unknown(), v.toNumber(), v.integer(), v.minValue(1), v.maxValue(100))
const listQuery = v.object({ limit: v.optional(limit, 20) })

export default new Bunny()
  .get("/users", { query: listQuery }, ({ query }) => ok({ query, items: [] }))
  .post("/users", { body: createUserBody }, ({ body }) => created({ id: "u_1", ...body }))
`

export const validation: Exercise = {
  starter: { entry: "src/app.ts", files: { "src/app.ts": starter } },
  solution: { entry: "src/app.ts", files: { "src/app.ts": solution } },
  checks: [
    {
      label: 'A valid user is created with role "member"',
      request: {
        method: "POST",
        path: "/users",
        headers: JSON_HEADERS,
        body: '{"email":"ada@example.com"}',
      },
      expect: { status: 201, json: { email: "ada@example.com", role: "member" } },
    },
    {
      label: "An invalid email is a 400 with code validation_failed",
      request: {
        method: "POST",
        path: "/users",
        headers: JSON_HEADERS,
        body: '{"email":"not-an-email"}',
      },
      expect: { status: 400, json: { error: { code: "validation_failed" } } },
    },
    {
      label: "A role outside the list is refused",
      request: {
        method: "POST",
        path: "/users",
        headers: JSON_HEADERS,
        body: '{"email":"ada@example.com","role":"owner"}',
      },
      expect: { status: 400, json: { error: { code: "validation_failed" } } },
    },
    {
      label: "?limit=5 reaches the handler as the number 5",
      request: { method: "GET", path: "/users?limit=5", headers: {} },
      expect: { status: 200, json: { query: { limit: 5 } } },
    },
    {
      label: "limit is 20 when left out",
      request: { method: "GET", path: "/users", headers: {} },
      expect: { status: 200, json: { query: { limit: 20 } } },
    },
    {
      label: "?limit=500 is refused",
      request: { method: "GET", path: "/users?limit=500", headers: {} },
      expect: { status: 400, json: { error: { code: "validation_failed" } } },
    },
  ],
}
