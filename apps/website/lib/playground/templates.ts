/**
 * The projects the playground starts from. `test/playground.test.ts` runs every one through the
 * real packages and checks each sample request's status, so a template cannot rot.
 */
import type { PlaygroundProject, PlaygroundRequest } from "./protocol"

export interface SampleRequest extends PlaygroundRequest {
  readonly label: string
  /** The status the request answers with on a freshly loaded template. */
  readonly expectStatus: number
}

export interface PlaygroundTemplate extends PlaygroundProject {
  readonly id: string
  readonly title: string
  readonly summary: string
  /** The guide that explains what the template shows. */
  readonly docs: string
  readonly samples: readonly SampleRequest[]
}

const JSON_HEADERS = { "content-type": "application/json" }

/** The same file `bunny init` writes for the `minimal` template; a test keeps them equal. */
const MINIMAL_APP = `import { Bunny, ok } from "@bunnyts/core"

export default new Bunny()
  .get("/health", () => ok({ ok: true }))
  .get("/hello/:name", ({ params }) => ok({ hello: params.name }))
`

const VALIDATION_APP = `import { Bunny, created, ok } from "@bunnyts/core"
import * as v from "valibot"

const createUserBody = v.object({
  email: v.pipe(v.string(), v.email()),
  role: v.optional(v.picklist(["member", "admin"]), "member"),
})

const limit = v.pipe(v.unknown(), v.toNumber(), v.integer(), v.minValue(1), v.maxValue(100))
const listQuery = v.object({ limit: v.optional(limit, 20) })

export default new Bunny()
  .get("/users", { query: listQuery }, ({ query }) => {
    // query.limit is a number between 1 and 100: the schema parsed and checked it.
    return ok({ limit: query.limit, items: [] })
  })
  .post("/users", { body: createUserBody }, ({ body }) => {
    // body: { email: string; role: "member" | "admin" }
    return created({ id: crypto.randomUUID(), ...body })
  })
`

const MIDDLEWARE_APP = `import { Bunny, ok, unauthorized } from "@bunnyts/core"
import { serverTiming } from "./middleware/timing"

export default new Bunny()
  // Runs once per request; its result is typed on ctx in every handler below.
  .derive(({ req }) => ({
    requestId: req.headers.get("x-request-id") ?? crypto.randomUUID(),
  }))
  .use(serverTiming)
  .get("/ping", ({ ctx }) => {
    console.log("ping", ctx.requestId)
    return ok({ pong: true, requestId: ctx.requestId })
  })
  .get("/private", ({ req, ctx }) => {
    if (req.headers.get("authorization") !== "Bearer demo-token") {
      return unauthorized({ code: "missing_token" })
    }
    return ok({ secret: 42, requestId: ctx.requestId })
  })
`

const TIMING_MIDDLEWARE = `import { type Middleware } from "@bunnyts/core"

export const serverTiming: Middleware = async ({ next }) => {
  const start = performance.now()
  const res = await next()
  if (res instanceof Response) {
    res.headers.set("server-timing", \`app;dur=\${(performance.now() - start).toFixed(2)}\`)
  }
  return res
}
`

const TODO_APP = `import { type BunnyApp, app, conflict, created, decorate, notFound, ok, route } from "@bunnyts/core"
import { CreateTodo, TodoParams } from "./schemas"
import { type TodoStore, memoryStore } from "./store"

declare module "@bunnyts/core" {
  interface AppContext {
    readonly store: TodoStore
  }
}

const list = route.get("/todos").handle(async (c) => ok(await c.ctx.store.list()))

const create = route
  .post("/todos")
  .body(CreateTodo)
  .handle(async (c) => created(await c.ctx.store.create({ title: c.body.title })))

const toggle = route
  .patch("/todos/:id")
  .params(TodoParams)
  .handle(async (c) => {
    const updated = await c.ctx.store.toggle(c.params.id)
    if (!updated) return notFound({ code: "not_found" })
    return ok(updated)
  })

const remove = route
  .delete("/todos/:id")
  .params(TodoParams)
  .handle(async (c) => {
    const removed = await c.ctx.store.remove(c.params.id)
    if (!removed) return conflict({ code: "not_found_or_already_removed" })
    return ok({ removed: c.params.id })
  })

const todos: BunnyApp = app({
  routes: [list, create, toggle, remove],
  // Built once when the app starts. Edit any file and the store starts empty again.
  plugins: [decorate(() => ({ store: memoryStore() }))],
})

export default todos
`

const TODO_SCHEMAS = `import * as v from "valibot"

export const CreateTodo = v.object({
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
})

export const TodoParams = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
})
`

const TODO_STORE = `export interface Todo {
  readonly id: string
  readonly title: string
  readonly done: boolean
}

export interface TodoStore {
  list(): Promise<readonly Todo[]>
  create(input: { title: string }): Promise<Todo>
  toggle(id: string): Promise<Todo | null>
  remove(id: string): Promise<boolean>
}

export function memoryStore(): TodoStore {
  const items = new Map<string, Todo>()
  let nextId = 1
  return {
    async list() {
      return [...items.values()]
    },
    async create({ title }) {
      const todo: Todo = { id: String(nextId++), title, done: false }
      items.set(todo.id, todo)
      return todo
    },
    async toggle(id) {
      const existing = items.get(id)
      if (!existing) return null
      const updated = { ...existing, done: !existing.done }
      items.set(id, updated)
      return updated
    },
    async remove(id) {
      return items.delete(id)
    },
  }
}
`

const OPENAPI_APP = `import { Bunny, ok } from "@bunnyts/core"
import { openapiHandlers } from "@bunnyts/openapi"
import { valibotConverter } from "@bunnyts/openapi-valibot"
import * as v from "valibot"

const api = new Bunny().post(
  "/users",
  { body: v.object({ email: v.pipe(v.string(), v.email()) }), meta: { summary: "Create user" } },
  ({ body }) => ok({ email: body.email }),
)

const oa = openapiHandlers(api.build(), {
  title: "Playground API",
  version: "1.0.0",
  specUrl: "/openapi.json",
  converters: [valibotConverter],
})

// The spec is generated from the routes above: change a schema and send the request again.
api.get("/openapi.json", ({ req }) => oa.spec(req))

export default api
`

export const PLAYGROUND_TEMPLATES: readonly PlaygroundTemplate[] = [
  {
    id: "minimal",
    title: "Minimal",
    summary: "Two routes and a path parameter: what `bunny init` writes.",
    docs: "/docs/routing",
    entry: "src/app.ts",
    files: { "src/app.ts": MINIMAL_APP },
    samples: [
      { label: "Say hello", method: "GET", path: "/hello/ada", headers: {}, expectStatus: 200 },
      { label: "Health", method: "GET", path: "/health", headers: {}, expectStatus: 200 },
      { label: "No such route", method: "GET", path: "/missing", headers: {}, expectStatus: 404 },
    ],
  },
  {
    id: "validation",
    title: "Validation",
    summary: "Body and query schemas with Valibot, and the error a bad request gets.",
    docs: "/docs/validation",
    entry: "src/app.ts",
    files: { "src/app.ts": VALIDATION_APP },
    samples: [
      {
        label: "Create a user",
        method: "POST",
        path: "/users",
        headers: JSON_HEADERS,
        body: '{\n  "email": "ada@example.com"\n}',
        expectStatus: 201,
      },
      {
        label: "Invalid email",
        method: "POST",
        path: "/users",
        headers: JSON_HEADERS,
        body: '{\n  "email": "not-an-email"\n}',
        expectStatus: 400,
      },
      {
        label: "List with a limit",
        method: "GET",
        path: "/users?limit=5",
        headers: {},
        expectStatus: 200,
      },
      {
        label: "Limit out of range",
        method: "GET",
        path: "/users?limit=500",
        headers: {},
        expectStatus: 400,
      },
    ],
  },
  {
    id: "middleware",
    title: "Middleware",
    summary: "`derive()` for per-request context, a timing middleware, and an early 401.",
    docs: "/docs/middleware",
    entry: "src/app.ts",
    files: { "src/app.ts": MIDDLEWARE_APP, "src/middleware/timing.ts": TIMING_MIDDLEWARE },
    samples: [
      {
        label: "Ping",
        method: "GET",
        path: "/ping",
        headers: { "x-request-id": "req-1" },
        expectStatus: 200,
      },
      {
        label: "Private, no token",
        method: "GET",
        path: "/private",
        headers: {},
        expectStatus: 401,
      },
      {
        label: "Private, with token",
        method: "GET",
        path: "/private",
        headers: { authorization: "Bearer demo-token" },
        expectStatus: 200,
      },
    ],
  },
  {
    id: "todo",
    title: "Todo API",
    summary: "A small CRUD API across three files, with an in-memory store on `ctx`.",
    docs: "/docs/context",
    entry: "src/app.ts",
    files: { "src/app.ts": TODO_APP, "src/schemas.ts": TODO_SCHEMAS, "src/store.ts": TODO_STORE },
    samples: [
      {
        label: "Add a todo",
        method: "POST",
        path: "/todos",
        headers: JSON_HEADERS,
        body: '{\n  "title": "Try the playground"\n}',
        expectStatus: 201,
      },
      { label: "List todos", method: "GET", path: "/todos", headers: {}, expectStatus: 200 },
      { label: "Toggle todo 1", method: "PATCH", path: "/todos/1", headers: {}, expectStatus: 200 },
      {
        label: "Delete todo 1",
        method: "DELETE",
        path: "/todos/1",
        headers: {},
        expectStatus: 200,
      },
    ],
  },
  {
    id: "openapi",
    title: "OpenAPI",
    summary: "An OpenAPI document generated from the routes and their schemas.",
    docs: "/docs/openapi",
    entry: "src/app.ts",
    files: { "src/app.ts": OPENAPI_APP },
    samples: [
      {
        label: "Read the spec",
        method: "GET",
        path: "/openapi.json",
        headers: {},
        expectStatus: 200,
      },
      {
        label: "Create a user",
        method: "POST",
        path: "/users",
        headers: JSON_HEADERS,
        body: '{\n  "email": "ada@example.com"\n}',
        expectStatus: 200,
      },
    ],
  },
]

export function findTemplate(id: string | null | undefined): PlaygroundTemplate | undefined {
  return PLAYGROUND_TEMPLATES.find((template) => template.id === id)
}
