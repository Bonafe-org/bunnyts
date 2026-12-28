import { afterAll, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ROUTE_GRAPH_SCHEMA } from "../../../../tools/registry/schema.ts"

const BIN = join(import.meta.dir, "../bin.ts")
const CORE = join(import.meta.dir, "../../../core/src/index.ts")
const dir = mkdtempSync(join(tmpdir(), "bunny-routes-"))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

writeFileSync(
  join(dir, "app.ts"),
  `import { Bunny, created, ok } from ${JSON.stringify(CORE)}
const any = { "~standard": { version: 1, vendor: "test", validate: (value) => ({ value }) } }
export default new Bunny()
  .get("/health", () => ok({}))
  .post(
    "/notes/:id",
    {
      params: any,
      body: any,
      responses: { 201: any },
      throws: { 409: any, 404: any },
      errors: { TAKEN: any },
      meta: {
        name: "addNote",
        summary: "Add a note",
        tags: ["notes"],
        version: "2",
        deprecated: { reason: "old" },
        internal: true,
        authEndpoint: true,
        mcp: { description: "Add a note" },
      },
    },
    () => created({}),
  )
`,
)

function run(...args: string[]) {
  const child = Bun.spawnSync(["bun", BIN, ...args], { cwd: dir })
  expect(child.stderr.toString()).toBe("")
  return JSON.parse(child.stdout.toString())
}

describe("bunny routes --json", () => {
  const graph = run("routes", "app.ts", "--json")

  test("prints every field, with null for what a route leaves out", () => {
    expect(graph).toEqual({
      $schema: ROUTE_GRAPH_SCHEMA.$id,
      schema: 1,
      entry: "app.ts",
      routes: [
        {
          method: "GET",
          path: "/health",
          name: null,
          summary: null,
          tags: [],
          version: null,
          deprecated: false,
          internal: false,
          mcp: false,
          auth: false,
          validates: [],
          statuses: [],
          errors: [],
          client: null,
        },
        {
          method: "POST",
          path: "/notes/:id",
          name: "addNote",
          summary: "Add a note",
          tags: ["notes"],
          version: "2",
          deprecated: true,
          internal: true,
          mcp: true,
          auth: true,
          validates: ["params", "body"],
          statuses: [201, 404, 409],
          errors: ["TAKEN"],
          client: null,
        },
      ],
    })
  })

  test("the published schema names exactly these fields", () => {
    const item = ROUTE_GRAPH_SCHEMA.properties.routes.items
    expect(Object.keys(graph.routes[0])).toEqual([...item.required])
    expect(Object.keys(item.properties)).toEqual([...item.required])
    expect(Object.keys(ROUTE_GRAPH_SCHEMA.properties)).toEqual(Object.keys(graph))
  })

  test("filters keep the same shape", () => {
    const filtered = run("routes", "app.ts", "--json", "--method", "GET")
    expect(filtered).toEqual({ ...graph, routes: [graph.routes[0]] })
  })
})

describe("bunny bench --json", () => {
  test("gives an interval around each percentile, and the route's status", () => {
    const report = run("bench", "app.ts", "--path", "/health", "-n", "2000", "--json")
    expect(report.status).toBe(200)
    for (const [value, [low, high]] of [
      [report.p50_us, report.p50_interval_us],
      [report.p95_us, report.p95_interval_us],
    ]) {
      expect(low).toBeGreaterThan(0)
      expect(value).toBeGreaterThanOrEqual(low)
      expect(value).toBeLessThanOrEqual(high)
    }
  })

  test("reports a route that doesn't exist", () => {
    const child = Bun.spawnSync(
      ["bun", BIN, "bench", "app.ts", "--path", "/nope", "-n", "10", "--json"],
      { cwd: dir },
    )
    expect(JSON.parse(child.stdout.toString()).status).toBe(404)
  })
})
