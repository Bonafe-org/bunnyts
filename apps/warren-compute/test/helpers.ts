import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ComputeRequest } from "bunny-warren/compute"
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
  await writeFile(join(outside, "secret.txt"), "do not read")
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
