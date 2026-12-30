/** The task handlers and labels a registry turns into. */
import { expect, test } from "bun:test"
import { PermanentFailure, Redacted, type TaskContext } from "bunny-warren/worker"
import { ComputeRegistry } from "../src/backend.ts"
import { TypeScriptBackend } from "../src/typescript/backend.ts"
import { computeHandlers, computeLabels } from "../src/worker.ts"
import { fakeNative, HELLO_SHA256, workspace } from "./helpers.ts"

// The rules Warren applies to a label and to a task kind (apps/warren/src/domain/task.ts).
const LABEL = /^[a-z0-9][a-z0-9._:-]{0,62}$/
const KIND = /^[a-z][a-z0-9_.-]{0,62}$/

const context = (kind: string, input: Record<string, unknown>): TaskContext => ({
  task: { id: "task-1", projectId: "p", kind, input, correlationId: "task-1" },
  attempt: 1,
  signal: new AbortController().signal,
  credential: Redacted.make("unused"),
  progress: () => {},
})

test("labels and kinds are ones Warren accepts", async () => {
  await using ws = await workspace()
  const registry = new ComputeRegistry({
    backends: [fakeNative("ok"), new TypeScriptBackend()],
    roots: [ws.root],
  })
  await registry.refresh()
  const labels = computeLabels(registry)
  expect(labels).toEqual([
    "compute:code.search",
    "compute:content.hash",
    "compute:filesystem.scan",
    "compute:repository.diff",
    "compute-backend:fake",
    "compute-backend:typescript",
  ])
  for (const label of labels) expect(label).toMatch(LABEL)
  const kinds = Object.keys(computeHandlers(registry))
  expect(kinds).toEqual([
    "compute.code.search",
    "compute.content.hash",
    "compute.filesystem.scan",
    "compute.repository.diff",
  ])
  for (const kind of kinds) expect(kind).toMatch(KIND)
})

test("a handler runs the request and returns a contract result", async () => {
  await using ws = await workspace()
  const registry = new ComputeRegistry({ backends: [new TypeScriptBackend()], roots: [ws.root] })
  await registry.refresh()
  const handler = computeHandlers(registry)["compute.content.hash"]!
  const result = await handler(
    context("compute.content.hash", {
      schemaVersion: 1,
      capability: "content.hash",
      input: { root: ws.root, paths: ["a.txt"] },
    }),
  )
  expect(result["output"]).toEqual({
    algorithm: "sha256",
    files: [{ path: "a.txt", sha256: HELLO_SHA256, bytes: 5 }],
  })
})

test("input that is not a request, or is for another capability, fails for good", async () => {
  await using ws = await workspace()
  const registry = new ComputeRegistry({ backends: [new TypeScriptBackend()], roots: [ws.root] })
  await registry.refresh()
  const handler = computeHandlers(registry)["compute.content.hash"]!
  for (const input of [
    {},
    { schemaVersion: 2, capability: "content.hash" },
    { schemaVersion: 1, capability: "other.thing" },
    {
      schemaVersion: 1,
      capability: "content.hash",
      input: { root: ws.outside, paths: ["secret.txt"] },
    },
  ]) {
    const err = await handler(context("compute.content.hash", input)).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(PermanentFailure)
    expect((err as Error).message).toStartWith("invalid_input")
  }
})

test("a backend fault is left retryable", async () => {
  await using ws = await workspace()
  const registry = new ComputeRegistry({ backends: [fakeNative("crash")], roots: [ws.root] })
  await registry.refresh()
  const handler = computeHandlers(registry)["compute.content.hash"]!
  const err = await handler(
    context("compute.content.hash", {
      schemaVersion: 1,
      capability: "content.hash",
      input: { root: ws.root, paths: ["a.txt"] },
    }),
  ).catch((e: unknown) => e)
  expect(err).toBeInstanceOf(Error)
  expect(err).not.toBeInstanceOf(PermanentFailure)
  expect((err as Error).message).toStartWith("backend_failed")
})
