// The getting-started section: its opening header, then the path from an empty folder to a compiled binary, one step per scroll.

import { CodePanel } from "./code-panel"
import { CreateCommand } from "./create-command"
import { Chapter } from "./landing/chapter"
import { type CollapseItem, Collapses } from "./landing/collapses"
import { SectionHeader } from "./landing/section-header"
import { Terminal } from "./terminal"
import type { CopyLabels, LandingCopy, StepId } from "@/lib/landing-copy"

const EXAMPLES = {
  routes: {
    filename: "src/app.ts",
    code: `import { Bunny, created, notFound, ok } from "@bunnyts/core"
import * as v from "valibot"

const CreateUser = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  email: v.pipe(v.string(), v.email()),
})

const users = new Map([["1", { id: "1", name: "Ada", email: "ada@bunnyts.bonafe.org" }]])

export default new Bunny()
  .get("/health", () => ok({ ok: true }))
  .get("/users", () => ok([...users.values()]))
  .get("/users/:id", ({ params }) => {
    const user = users.get(params.id)
    return user ? ok(user) : notFound({ code: "user_not_found" })
  })
  .post("/users", { body: CreateUser }, ({ body }) => {
    const user = { id: crypto.randomUUID(), ...body }
    users.set(user.id, user)
    return created(user)
  })`,
  },
  test: {
    filename: "test/app.test.ts",
    code: `import { describe, expect, test } from "bun:test"
import app from "../src/app.ts"

describe("users", () => {
  test("GET /users/:id", async () => {
    const res = await app.fetch(new Request("http://localhost/users/1"))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ name: "Ada" })
  })

  test("POST /users", async () => {
    const res = await app.fetch(
      new Request("http://localhost/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Grace", email: "grace@bunnyts.bonafe.org" }),
      }),
    )
    expect(res.status).toBe(201)
  })
})`,
  },
  client: {
    filename: "src/client.ts",
    code: `// bunx bunny add client && bunx bunny client ./client
import { build } from "./client/client.js"

const api = build({ baseUrl: "http://localhost:3000" })

const users = await api.getUsers()
const ada = await api.getUsersById({ params: { id: "1" } })
const grace = await api.postUsers({
  body: { name: "Grace", email: "grace@bunnyts.bonafe.org" },
})`,
  },
  openapi: {
    filename: "src/docs.ts",
    code: `// bunx bunny add openapi && bunx bunny openapi openapi.json
import { Bunny } from "@bunnyts/core"
import { openapiHandlers } from "@bunnyts/openapi"
import api from "./app.ts"

const docs = openapiHandlers(api.build(), { title: "Users API", version: "1.0.0" })

export default new Bunny()
  .use(api)
  .get("/openapi.json", ({ req }) => docs.spec(req))
  .get("/docs", ({ req }) => docs.docs(req))`,
  },
  mcp: {
    filename: "src/mcp.ts",
    code: `// bunx bunny add mcp && bunx bunny mcp
import { Bunny, ok } from "@bunnyts/core"
import { mcpServer } from "@bunnyts/mcp"

const api = new Bunny().get(
  "/users",
  { meta: { name: "users.list", mcp: { description: "List all users" } } },
  () => ok([...users.values()]),
)

const mcp = mcpServer(api.build())
Bun.serve({ port: 5174, fetch: mcp.handle })`,
  },
  build: {
    filename: "terminal · app/",
    code: `bunx bunny build
PORT=3000 ./dist/app

bunx bunny build --explain
bunx bunny build --bundle --minify`,
    copyText: "bunx bunny build\nPORT=3000 ./dist/app",
  },
} as const

type ExampleId = keyof typeof EXAMPLES

/** The walkthrough's steps in order; all but the first show a code sample. */
const STEP_IDS = ["setup", ...Object.keys(EXAMPLES)] as readonly StepId[]

export function GettingStarted({
  copy,
  labels,
}: {
  readonly copy: LandingCopy["gettingStarted"]
  readonly labels: CopyLabels
}) {
  return (
    <SectionHeader
      id="get-started"
      scene="build"
      eyebrow={copy.eyebrow}
      title={copy.title}
      action={<CreateCommand location="terminal" className="landing-command" labels={labels} />}
      discover={{ label: copy.discover, href: "#examples" }}
    >
      {copy.body}
    </SectionHeader>
  )
}

export function StarterExamples({
  copy,
  labels,
}: {
  readonly copy: LandingCopy["examples"]
  readonly labels: CopyLabels
}) {
  const steps: readonly CollapseItem[] = STEP_IDS.map((id) => ({
    key: id,
    label: copy.steps[id],
    body:
      id === "setup" ? (
        <Terminal copy={copy.terminal} />
      ) : (
        <CodePanel {...EXAMPLES[id as ExampleId]} labels={labels} />
      ),
  }))

  return (
    <Chapter id="examples" scene="build" screens={steps.length - 1} reach="tall" label={copy.title}>
      <div data-panel="right" className="landing-panel landing-panel-right" />
      <div className="landing-container landing-sphere">
        <h2 data-split="words" className="landing-sphere-title">
          {copy.title}
        </h2>
        <div className="landing-sphere-list">
          <Collapses items={steps} variant="media" />
        </div>
      </div>
    </Chapter>
  )
}
