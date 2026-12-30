// The Learning Center: every lesson has its prose, every exercise is solvable and not already
// solved, and the code readers are shown type-checks against the real packages.
import { describe, expect, test } from "bun:test"
import { mkdir, readdir, rm } from "node:fs/promises"
import { join } from "node:path"
import { parseProgress } from "../components/learn/progress"
import { FLAT_LESSONS, TRACKS } from "../lib/learn/curriculum"
import { EXERCISES } from "../lib/learn/exercises"
import { evaluateChecks, type LessonCheck } from "../lib/learn/types"
import type { PlaygroundProject, RunOutcome } from "../lib/playground/protocol"
import { PLAYGROUND_TEMPLATES } from "../lib/playground/templates"
import { PLAYGROUND_MODULES } from "../playground/modules"
import { createRunner } from "../playground/run"

const SITE = join(import.meta.dir, "..")

// The content loaders resolve `content/` from the working directory when they are first
// imported, as they do under Next.js, so import them from the website's folder.
const cwd = process.cwd()
process.chdir(SITE)
const [{ FLAT_DOCS }, { lessonSearchRecords, readLessonSource }] = await Promise.all([
  import("../lib/docs"),
  import("../lib/learn"),
]).finally(() => process.chdir(cwd))

async function mark(project: PlaygroundProject, checks: readonly LessonCheck[]) {
  const run = createRunner(PLAYGROUND_MODULES)
  const result = await run(
    project,
    checks.map((check) => check.request),
    true,
  )
  return evaluateChecks(checks, result.outcomes)
}

describe("curriculum", () => {
  test("lesson ids and addresses are unique, and numbered in order", () => {
    expect(new Set(FLAT_LESSONS.map((lesson) => lesson.id)).size).toBe(FLAT_LESSONS.length)
    expect(new Set(FLAT_LESSONS.map((lesson) => lesson.href)).size).toBe(FLAT_LESSONS.length)
    expect(FLAT_LESSONS.map((lesson) => lesson.number)).toEqual(
      FLAT_LESSONS.map((_, index) => index + 1),
    )
    expect(new Set(TRACKS.map((track) => track.id)).size).toBe(TRACKS.length)
  })

  test("every lesson has prose, and every prose file has a lesson", async () => {
    const files: string[] = []
    for (const track of await readdir(join(SITE, "content/learn"))) {
      for (const file of await readdir(join(SITE, "content/learn", track))) {
        files.push(`${track}/${file}`)
      }
    }
    expect(files.sort()).toEqual(
      FLAT_LESSONS.map((lesson) => `${lesson.track.id}/${lesson.id}.mdx`).sort(),
    )
    for (const lesson of FLAT_LESSONS) {
      const source = await readLessonSource(lesson)
      // The title and summary come from the curriculum, so the page has exactly one h1.
      expect(source.startsWith("---")).toBe(false)
      expect(source).not.toMatch(/^# /m)
    }
  })

  test("an interactive lesson has an exercise and a guided one has checkpoints", () => {
    for (const lesson of FLAT_LESSONS) {
      if (lesson.kind === "interactive") {
        expect(Object.hasOwn(EXERCISES, lesson.id)).toBe(true)
        expect(lesson.checkpoints).toBeUndefined()
      } else {
        expect(Object.hasOwn(EXERCISES, lesson.id)).toBe(false)
        expect(lesson.checkpoints?.length).toBeGreaterThan(0)
      }
      expect(lesson.objectives.length).toBeGreaterThan(0)
    }
    const interactive = FLAT_LESSONS.filter((lesson) => lesson.kind === "interactive")
    expect(Object.keys(EXERCISES).sort()).toEqual(interactive.map((lesson) => lesson.id).sort())
  })

  test("every 'read more' link is a docs page or the explorer", () => {
    const pages = new Set(FLAT_DOCS.map((doc) => doc.href))
    for (const lesson of FLAT_LESSONS) {
      expect(lesson.docs.length).toBeGreaterThan(0)
      for (const link of lesson.docs) {
        const path = link.href.split("?")[0]!
        expect(`${lesson.id}: ${path} ${pages.has(path) || path === "/explorer"}`).toBe(
          `${lesson.id}: ${path} true`,
        )
      }
    }
  })

  test("lessons and their headings are in the search index", async () => {
    const records = await lessonSearchRecords()
    for (const lesson of FLAT_LESSONS) {
      expect(records.some((record) => record.id === lesson.href)).toBe(true)
    }
    expect(records.some((record) => record.href === "/learn/build/validation#your-task")).toBe(true)
    expect(new Set(records.map((record) => record.id)).size).toBe(records.length)
  })
})

describe("exercises", () => {
  for (const [id, exercise] of Object.entries(EXERCISES)) {
    test(`${id}: the solution passes every check on the real packages`, async () => {
      const results = await mark(exercise.solution, exercise.checks)
      expect(results.filter((result) => !result.passed)).toEqual([])
      expect(results).toHaveLength(exercise.checks.length)
    })

    test(`${id}: the starter runs, and leaves something to do`, async () => {
      const run = createRunner(PLAYGROUND_MODULES)
      const loaded = await run(exercise.starter, [exercise.checks[0]!.request], true)
      // A starter that does not load would fail every check for the wrong reason.
      expect(loaded.outcomes[0]?.ok).toBe(true)
      const results = await mark(exercise.starter, exercise.checks)
      expect(results.some((result) => !result.passed)).toBe(true)
    })

    test(`${id}: check labels are unique and the editor opens on a real file`, () => {
      const labels = exercise.checks.map((check) => check.label)
      expect(new Set(labels).size).toBe(labels.length)
      for (const project of [exercise.starter, exercise.solution]) {
        expect(Object.hasOwn(project.files, project.entry)).toBe(true)
      }
      expect(Object.keys(exercise.solution.files)).toEqual(Object.keys(exercise.starter.files))
    })
  }
})

describe("marking", () => {
  const answered = (
    status: number,
    body: string,
    headers: [string, string][] = [],
  ): RunOutcome => ({
    ok: true,
    logs: [],
    response: {
      status,
      statusText: "",
      headers,
      body,
      bodyBytes: body.length,
      truncated: false,
      binary: false,
      durationMs: 0,
    },
  })
  const check = (expect: LessonCheck["expect"]): LessonCheck => ({
    label: "check",
    request: { method: "GET", path: "/", headers: {} },
    expect,
  })
  const detail = (expectation: LessonCheck["expect"], outcome: RunOutcome) =>
    evaluateChecks([check(expectation)], [outcome])[0]?.detail

  test("the status must match", () => {
    expect(detail({ status: 200 }, answered(200, ""))).toBeUndefined()
    expect(detail({ status: 201 }, answered(200, ""))).toBe("Expected status 201, got 200.")
  })

  test("JSON is compared as a subset, and lists in full", () => {
    const body = '{"id":"1","tags":["a","b"],"owner":{"name":"ada","admin":false}}'
    expect(
      detail({ status: 200, json: { owner: { name: "ada" } } }, answered(200, body)),
    ).toBeUndefined()
    expect(detail({ status: 200, json: { owner: { name: "bob" } } }, answered(200, body))).toBe(
      'body.owner.name should be "bob", got "ada".',
    )
    expect(detail({ status: 200, json: { tags: ["a"] } }, answered(200, body))).toBe(
      "body.tags should have 1 item(s), got 2.",
    )
    expect(detail({ status: 200, json: { missing: true } }, answered(200, body))).toBe(
      "body.missing should be true, got undefined.",
    )
    expect(detail({ status: 200, json: { id: "1" } }, answered(200, "not json"))).toBe(
      "The response body is not JSON.",
    )
    expect(
      detail({ status: 200, json: { owner: { name: "ada" } } }, answered(200, '{"owner":null}')),
    ).toBe("body.owner should be an object, got null.")
  })

  test("a header can be required, with or without a value", () => {
    const outcome = answered(200, "", [["X-Request-Id", "abc"]])
    expect(detail({ status: 200, header: { name: "x-request-id" } }, outcome)).toBeUndefined()
    expect(
      detail({ status: 200, header: { name: "x-request-id", value: "abc" } }, outcome),
    ).toBeUndefined()
    expect(detail({ status: 200, header: { name: "x-request-id", value: "xyz" } }, outcome)).toBe(
      'The x-request-id header should be "xyz", got "abc".',
    )
    expect(detail({ status: 200, header: { name: "etag" } }, outcome)).toBe(
      "The response has no etag header.",
    )
  })

  test("text can be forbidden in the body", () => {
    expect(
      detail({ status: 500, bodyExcludes: "db-internal" }, answered(500, "at db-internal:5432")),
    ).toBe('The response body should not contain "db-internal".')
  })

  test("a project that did not load fails every check with the reason", () => {
    const failure: RunOutcome = {
      ok: false,
      logs: [],
      error: { phase: "compile", message: "Unexpected token (3:1)" },
    }
    const results = evaluateChecks([check({ status: 200 }), check({ status: 200 })], [failure])
    expect(results.map((result) => result.detail)).toEqual([
      "Unexpected token (3:1)",
      "Unexpected token (3:1)",
    ])
    // A request with no outcome at all is a failure too, not a pass.
    expect(
      evaluateChecks([check({ status: 200 }), check({ status: 200 })], [answered(200, "")])[1],
    ).toMatchObject({ passed: false })
  })
})

describe("progress", () => {
  test("stored progress is read back", () => {
    expect(parseProgress('{"completed":["setup"],"checkpoints":{"setup":[0,2]}}')).toEqual({
      completed: ["setup"],
      checkpoints: { setup: [0, 2] },
    })
  })

  test("anything else in storage is ignored, not trusted", () => {
    const empty = { completed: [], checkpoints: {} }
    for (const raw of [null, "", "not json", "null", "42", "[]"]) {
      expect(parseProgress(raw)).toEqual(empty)
    }
    expect(parseProgress('{"completed":"setup","checkpoints":[1]}')).toEqual(empty)
    expect(
      parseProgress(
        '{"completed":["a",1,null,{"b":1}],"checkpoints":{"a":[0,-1,1.5,"2"],"b":"x"}}',
      ),
    ).toEqual({ completed: ["a"], checkpoints: { a: [0] } })
  })
})

describe("the code readers are shown", () => {
  test("templates, starters and solutions type-check against the real packages", async () => {
    const projects: Record<string, PlaygroundProject> = {}
    for (const template of PLAYGROUND_TEMPLATES) projects[`template-${template.id}`] = template
    for (const [id, exercise] of Object.entries(EXERCISES)) {
      projects[`${id}-starter`] = exercise.starter
      projects[`${id}-solution`] = exercise.solution
    }
    // Proves the check can fail: this one must be reported.
    projects.control = {
      entry: "src/app.ts",
      files: { "src/app.ts": 'import { Bunny } from "@bunnyts/core"\nnew Bunny().nope()\n' },
    }

    // Inside the website, so the projects resolve the same packages the playground bundles.
    const out = join(SITE, ".project-check")
    await rm(out, { recursive: true, force: true })
    try {
      for (const [name, project] of Object.entries(projects)) {
        for (const [path, code] of Object.entries(project.files)) {
          await mkdir(join(out, name, path, ".."), { recursive: true })
          await Bun.write(join(out, name, path), code)
        }
      }
      await Bun.write(
        join(out, "tsconfig.json"),
        JSON.stringify({
          extends: "../playground/tsconfig.json",
          // A starter may import what only its solution uses.
          compilerOptions: { noUnusedLocals: false, noUnusedParameters: false },
          include: ["./**/*.ts"],
        }),
      )
      const tsc = Bun.spawnSync(["bunx", "tsc", "--noEmit", "-p", out, "--pretty", "false"], {
        cwd: SITE,
      })
      const errors = tsc.stdout
        .toString()
        .split("\n")
        .filter((line) => line.includes("error TS"))
        .map((line) => line.replaceAll("\\", "/").replace(/^.*\.project-check\//, ""))
      expect(errors.filter((line) => !line.startsWith("control/"))).toEqual([])
      expect(errors.filter((line) => line.startsWith("control/"))).toHaveLength(1)
    } finally {
      await rm(out, { recursive: true, force: true })
    }
  }, 120_000)
})
