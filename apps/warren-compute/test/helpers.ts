import { expect } from "bun:test"
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { ComputeFailure, ComputeRequest, type ComputeResult } from "bunny-warren/compute"
import { type ComputeBackend, ComputeRegistry } from "../src/backend.ts"
import { TypeScriptBackend } from "../src/typescript/backend.ts"
import { NativeBackend } from "../src/native/runner.ts"

const FAKE = join(import.meta.dir, "fixtures", "fake-native.ts")

/** A native backend whose program is the fake, behaving as `mode` says. */
export function fakeNative(mode: string, maxConcurrent?: number): NativeBackend {
  return new NativeBackend({
    name: "fake",
    command: [process.execPath, FAKE, mode],
    ...(maxConcurrent === undefined ? {} : { maxConcurrent }),
  })
}

export const HELLO_SHA256 = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"

export interface Workspace extends AsyncDisposable {
  /** Authorised root holding `a.txt` ("hello"), `empty.txt` and `dir/b.txt`. */
  readonly root: string
  /** A directory next to the root, holding `secret.txt`. Never authorised. */
  readonly outside: string
}

export async function workspace(): Promise<Workspace> {
  const base = await realpath(await mkdtemp(join(tmpdir(), "warren-compute-")))
  const root = join(base, "repo")
  const outside = join(base, "outside")
  await mkdir(join(root, "dir"), { recursive: true })
  await mkdir(outside)
  await writeFile(join(root, "a.txt"), "hello")
  await writeFile(join(root, "empty.txt"), "")
  await writeFile(join(root, "dir", "b.txt"), "b")
  await writeFile(join(outside, "secret.txt"), SECRET)
  return {
    root,
    outside,
    [Symbol.asyncDispose]: () => rm(base, { recursive: true, force: true }),
  }
}

export function hashRequest(
  root: string,
  paths: string[],
  extra: Record<string, unknown> = {},
): ComputeRequest {
  return ComputeRequest.parse({
    schemaVersion: 1,
    capability: "content.hash",
    input: { root, paths },
    ...extra,
  })
}

export const live = (): AbortSignal => new AbortController().signal

export async function failureOf(work: Promise<unknown>): Promise<ComputeFailure> {
  const err = await work.then(
    () => null,
    (e: unknown) => e,
  )
  expect(err).toBeInstanceOf(ComputeFailure)
  return err as ComputeFailure
}

export function computeRequest(
  capability: string,
  input: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): ComputeRequest {
  return ComputeRequest.parse({ schemaVersion: 1, capability, input, ...extra })
}

/** Writes files below `root`, creating their directories. */
export async function writeFiles(
  root: string,
  files: Record<string, string | Uint8Array>,
): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), content)
  }
}

/** Runs git in `cwd` as a fixed test identity and returns what it printed. */
export function git(cwd: string, ...args: string[]): string {
  const done = Bun.spawnSync(
    [
      "git",
      "-c",
      "user.name=Warren Test",
      "-c",
      "user.email=warren-test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "-c",
      "core.autocrlf=false",
      ...args,
    ],
    { cwd, stdout: "pipe", stderr: "pipe" },
  )
  if (done.exitCode !== 0) throw new Error(`git ${args[0]} failed: ${done.stderr.toString()}`)
  return done.stdout.toString().trim()
}

/** An empty directory next to an unauthorised one, turned into a git work tree on `main`. */
export async function repository(
  files: Record<string, string | Uint8Array> = {},
): Promise<Workspace> {
  const base = await realpath(await mkdtemp(join(tmpdir(), "warren-compute-")))
  const root = join(base, "repo")
  const outside = join(base, "outside")
  await mkdir(root)
  await mkdir(outside)
  await writeFile(join(outside, "secret.txt"), SECRET)
  git(root, "init", "--quiet", "--initial-branch=main")
  await writeFiles(root, files)
  return {
    root,
    outside,
    [Symbol.asyncDispose]: () => rm(base, { recursive: true, force: true }),
  }
}

/** Stages everything and commits it. Returns the commit id. */
export function commitAll(root: string, message: string): string {
  git(root, "add", "--all")
  git(root, "commit", "--quiet", "--allow-empty", "-m", message)
  return git(root, "rev-parse", "HEAD")
}

/** What `outside/secret.txt` holds. It must never show up in a result or an error. */
export const SECRET = "do not read"

/**
 * Links `root/link.txt` to the secret file and `root/linkdir` to the directory holding
 * it. Says which links the platform allowed: Windows may refuse the file link.
 */
export async function linkOutside(ws: Workspace): Promise<{ file: boolean; directory: boolean }> {
  const attempt = async (make: () => Promise<void>): Promise<boolean> =>
    make().then(
      () => true,
      () => false,
    )
  return {
    file: await attempt(() => symlink(join(ws.outside, "secret.txt"), join(ws.root, "link.txt"))),
    directory: await attempt(() =>
      symlink(
        ws.outside,
        join(ws.root, "linkdir"),
        process.platform === "win32" ? "junction" : "dir",
      ),
    ),
  }
}

/** A registry over `backends` (default: TypeScript alone) that may read `root`. */
export async function registryFor(
  root: string,
  backends: readonly ComputeBackend[] = [new TypeScriptBackend()],
): Promise<ComputeRegistry> {
  const registry = new ComputeRegistry({ backends, roots: [root] })
  await registry.refresh()
  return registry
}

/** Runs one request on the TypeScript backend. */
export async function run(
  root: string,
  capability: string,
  input: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Promise<ComputeResult> {
  const registry = await registryFor(root)
  return registry.execute("t", computeRequest(capability, { root, ...input }, extra), live())
}
