/**
 * The Learning Center's shape: tracks, their lessons, and what each lesson asks for. Prose
 * lives in `content/learn/<track>/<lesson>.mdx`; exercises in `lib/learn/lessons/`.
 */

/** `interactive` lessons are checked in the browser; `guided` ones run on the reader's machine. */
export type LessonKind = "interactive" | "guided"

export interface LessonLink {
  readonly label: string
  readonly href: string
}

export interface Lesson {
  /** Unique across tracks; also the last segment of the lesson's URL. */
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly kind: LessonKind
  /** What the reader can do afterwards. */
  readonly objectives: readonly string[]
  /** The guides that cover the same ground in full. */
  readonly docs: readonly LessonLink[]
  /** Guided lessons only: what the reader confirms having seen. */
  readonly checkpoints?: readonly string[]
}

export interface Track {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly lessons: readonly Lesson[]
}

export const TRACKS: readonly Track[] = [
  {
    id: "start",
    title: "Start here",
    summary: "A project on your machine, then your first routes and responses.",
    lessons: [
      {
        id: "setup",
        title: "Create a project",
        summary: "Scaffold an app with Bun, run it, and call it.",
        kind: "guided",
        objectives: [
          "Scaffold a BunnyTS project with one command",
          "Run it in watch mode and call it with curl",
          "Know which file is the app and which is its test",
        ],
        docs: [
          { label: "Quick Start", href: "/docs/quick-start" },
          { label: "CLI", href: "/docs/cli" },
        ],
        checkpoints: [
          "`bun create bunnyts my-api --template minimal` finished and made a `my-api` folder",
          "`bun run dev` is running in one terminal",
          '`curl http://localhost:3000/health` answered `{"ok":true}`',
          "`bun test` reported one passing test",
        ],
      },
      {
        id: "first-route",
        title: "Your first route",
        summary: "Add a route with a path parameter and read it in the handler.",
        kind: "interactive",
        objectives: [
          "Register a route with a verb method",
          "Read a path parameter from `params`",
          "Answer with JSON using `ok()`",
        ],
        docs: [{ label: "Routing", href: "/docs/routing" }],
      },
      {
        id: "responses",
        title: "Statuses and responses",
        summary: "Answer 200, 204 and 404 with the response helpers.",
        kind: "interactive",
        objectives: [
          "Pick the helper that matches the status you mean",
          "Answer a missing resource with a machine-readable `code`",
          "Tell a 404 for a missing resource from a 405 for a missing method",
        ],
        docs: [
          { label: "Routing", href: "/docs/routing" },
          { label: "Errors", href: "/docs/errors" },
        ],
      },
    ],
  },
  {
    id: "build",
    title: "Build an API",
    summary: "Validated input, shared context, middleware, and errors a client can act on.",
    lessons: [
      {
        id: "validation",
        title: "Validate input",
        summary:
          "Describe a body and a query string with schemas, and let BunnyTS refuse the rest.",
        kind: "interactive",
        objectives: [
          "Attach a schema to a route's body and query",
          "Convert a query string value to a number in the schema",
          "Recognise the 400 a failed validation answers with",
        ],
        docs: [{ label: "Validation", href: "/docs/validation" }],
      },
      {
        id: "middleware",
        title: "Context and middleware",
        summary: "Derive per-request context, change a response, and stop a request early.",
        kind: "interactive",
        objectives: [
          "Add typed per-request values to `ctx` with `derive()`",
          "Write a middleware that changes the response after `next()`",
          "Write a middleware that answers without calling `next()`",
        ],
        docs: [
          { label: "Context & Middleware", href: "/docs/middleware" },
          { label: "Request lifecycle", href: "/explorer?view=lifecycle" },
        ],
      },
      {
        id: "errors",
        title: "Errors clients can act on",
        summary: "Throw an error with a status, a code and a fix; keep everything else private.",
        kind: "interactive",
        objectives: [
          "Throw an error with `createError()`",
          "Give it a stable `code` and a `fix`",
          "See that an unexpected error never reaches the client",
        ],
        docs: [{ label: "Errors", href: "/docs/errors" }],
      },
    ],
  },
  {
    id: "ship",
    title: "Ship it",
    summary: "Tests that need no server, a generated API description, and a production build.",
    lessons: [
      {
        id: "testing",
        title: "Test without a server",
        summary: "Call your routes in-process from `bun test`.",
        kind: "guided",
        objectives: [
          "Test a route with `app.fetch()` and no open port",
          "Assert on the status and the JSON body",
          "See a test fail for the right reason",
        ],
        docs: [
          { label: "Testing", href: "/docs/testing" },
          { label: "@bunnyts/testing", href: "/docs/packages/testing" },
        ],
        checkpoints: [
          "`test/hello.test.ts` exists and imports the app from `../src/app`",
          "`bun test` reports the new tests as passing",
          "Changing the expected status to 201 made `bun test` fail, and changing it back made it pass",
        ],
      },
      {
        id: "openapi",
        title: "Describe your API",
        summary: "Generate an OpenAPI document from the routes and schemas you already wrote.",
        kind: "interactive",
        objectives: [
          "Add a summary to a route with `meta`",
          "Build the OpenAPI handlers from the app",
          "Serve the document at `/openapi.json`",
        ],
        docs: [
          { label: "OpenAPI", href: "/docs/openapi" },
          { label: "@bunnyts/openapi", href: "/docs/packages/openapi" },
        ],
      },
      {
        id: "deploy",
        title: "Build for production",
        summary: "Check the project, compile it, and run the result.",
        kind: "guided",
        objectives: [
          "Run every project check with one command",
          "Compile the app with `bunny build`",
          "Run the compiled output the way a container would",
        ],
        docs: [
          { label: "Build & Deploy", href: "/docs/deploy" },
          { label: "Hosting", href: "/docs/hosting" },
        ],
        checkpoints: [
          "`bunx bunny check` exited without errors",
          "`bunx bunny build src/app.ts --bundle --minify` wrote `dist/app.js` and `dist/route-graph.json`",
          "`bun run dist/app.js` is running and `curl http://localhost:3000/health` answered",
        ],
      },
    ],
  },
]

export interface LessonEntry extends Lesson {
  readonly track: Track
  readonly href: string
  /** Position in the whole curriculum, from 1. */
  readonly number: number
}

export function lessonHref(trackId: string, lessonId: string): string {
  return `/learn/${trackId}/${lessonId}`
}

/** Tracks as one numbered list of lessons, in reading order. */
export function flattenTracks(tracks: readonly Track[]): readonly LessonEntry[] {
  return tracks
    .flatMap((track) =>
      track.lessons.map((lesson) => ({ ...lesson, track, href: lessonHref(track.id, lesson.id) })),
    )
    .map((lesson, index) => ({ ...lesson, number: index + 1 }))
}

export const FLAT_LESSONS: readonly LessonEntry[] = flattenTracks(TRACKS)

export function findLesson(trackId: string, lessonId: string): LessonEntry | undefined {
  return FLAT_LESSONS.find((lesson) => lesson.track.id === trackId && lesson.id === lessonId)
}
