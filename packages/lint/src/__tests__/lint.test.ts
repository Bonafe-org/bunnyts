/** Runs the plugin through the real `bun lint`, the way a project loads it. */

import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import plugin from "../index.ts"

const PLUGIN = resolve(import.meta.dir, "../index.ts").replaceAll("\\", "/")

/** Each entry is one file: `bad` must be reported by that rule alone, `good` by none. */
const CASES: Readonly<
  Record<string, { readonly bad: readonly string[]; readonly good: readonly string[] }>
> = {
  "client-ip": {
    bad: [
      `export const ip = (req: Request) => req.headers.get("X-Forwarded-For")`,
      `export const ip = (headers: Record<string, string>) => headers["x-real-ip"]`,
      "export const ip = (req: Request) => req.headers.get(`cf-connecting-ip`)",
    ],
    good: [
      `export const accept = (req: Request) => req.headers.get("accept")`,
      `export const strip = (req: Request) => req.headers.delete("x-forwarded-for")`,
      `export const stamp = (out: { headers: Record<string, string> }, ip: string) => {\n  out.headers["x-real-ip"] = ip\n}`,
      `export const cached = (map: Map<string, string>) => map.get("x-forwarded-for")`,
    ],
  },
  "no-error-leak": {
    bad: [
      `export async function f(run: () => Promise<void>) {\n  try {\n    await run()\n  } catch (e) {\n    return Response.json({ error: (e as Error).message })\n  }\n}`,
      `import { badRequest } from "@bunnyts/core"\nexport function f(run: () => void) {\n  try {\n    run()\n  } catch (err) {\n    return badRequest({ detail: String(err) })\n  }\n}`,
      `import { BunnyError } from "@bunnyts/core"\nexport function f(run: () => void) {\n  try {\n    run()\n  } catch (err) {\n    throw new BunnyError({ status: 500, message: \`failed: \${err}\` })\n  }\n}`,
      `export function f(run: () => void) {\n  try {\n    run()\n  } catch (err) {\n    if (err instanceof Error) return new Response(err.message)\n    throw err\n  }\n}`,
      `export function f(run: () => void) {\n  try {\n    run()\n  } catch (err: any) {\n    return new Response(err.stack.slice(0, 200))\n  }\n}`,
    ],
    good: [
      `export function f(run: () => void) {\n  try {\n    run()\n  } catch (err) {\n    console.error((err as Error).message)\n    return new Response("Something went wrong", { status: 500 })\n  }\n}`,
      `import { BunnyError, ok } from "@bunnyts/core"\nexport function f(run: () => void) {\n  try {\n    run()\n  } catch (err) {\n    if (err instanceof BunnyError) return ok({ error: err.message })\n    throw err\n  }\n}`,
      `import { BunnyError } from "@bunnyts/core"\nclass ParseError extends Error {}\nexport function f(run: () => void) {\n  try {\n    run()\n  } catch (err) {\n    if (!(err instanceof ParseError)) throw err\n    throw new BunnyError({ status: 400, message: err.message })\n  }\n}`,
      `import { ok } from "@bunnyts/core"\nexport const f = (note: { message: string }) => ok({ message: note.message })`,
      `import { ok } from "@bunnyts/core"\nexport function f(run: () => void, record: (text: string) => string) {\n  try {\n    run()\n  } catch (err) {\n    return ok({ id: record((err as Error).message) })\n  }\n}`,
    ],
  },
  "no-secret-fallback": {
    bad: [
      `export const secret = process.env.SESSION_SECRET ?? "dev-secret"`,
      `export const key = Bun.env.STRIPE_API_KEY || "sk_test_123"`,
    ],
    good: [
      `export const port = process.env.PORT ?? "3000"`,
      `export const secret = process.env.SESSION_SECRET ?? ""`,
      `export const secret = process.env.SESSION_SECRET ?? process.env.OLD_SECRET`,
    ],
  },
  "preserve-set-cookie": {
    bad: [
      `export function copy(from: Response, to: Headers) {\n  from.headers.forEach((value, name) => to.set(name, value))\n}`,
      `export function copy(from: Response, to: Headers) {\n  for (const [name, value] of from.headers) to.set(name, value)\n}`,
    ],
    good: [
      `export function copy(from: Response, to: Headers) {\n  from.headers.forEach((value, name) => to.append(name, value))\n}`,
      `export function index(items: Map<string, string>, to: Map<string, string>) {\n  items.forEach((value, name) => to.set(name, value))\n}`,
    ],
  },
  "timing-safe-secret": {
    bad: [
      `export const check = (given: string, apiKey: string) => given === apiKey`,
      `export const check = (req: { token: string }, expected: string) => req.token !== expected`,
      `export const check = (given: string, env: { API_TOKEN: string }) => given === env.API_TOKEN`,
    ],
    good: [
      `export const missing = (token: string | undefined) => token === undefined`,
      `export const kind = (token: string) => token === "eof"`,
      `export const same = (password: string, confirmPassword: string) => password === confirmPassword`,
      `export const isToken = (kind: number, Kind: { Token: number }) => kind === Kind.Token`,
      `export const next = (token: string, enc: string) => token !== enc`,
      `export const size = (token: string, max: number) => token.length === max`,
    ],
  },
}

interface FileResult {
  readonly filePath: string
  readonly messages: readonly { readonly ruleId: string | null }[]
}

let dir = ""
const reported = new Map<string, readonly (string | null)[]>()

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "bunny-lint-"))
  await Bun.write(join(dir, "package.json"), `{ "name": "lint-fixture", "type": "module" }`)
  await Bun.write(
    join(dir, "bunfig.toml"),
    `[lint]\nplugins = ["${PLUGIN}"]\n\n[lint.rules]\n${Object.keys(plugin.rules)
      .map((rule) => `"bunny/${rule}" = "error"\n`)
      .join("")}`,
  )
  for (const [rule, { bad, good }] of Object.entries(CASES)) {
    await Promise.all([
      ...bad.map((code, i) => Bun.write(join(dir, `${rule}.bad.${i}.ts`), `${code}\n`)),
      ...good.map((code, i) => Bun.write(join(dir, `${rule}.good.${i}.ts`), `${code}\n`)),
    ])
  }
  const proc = Bun.spawn([process.execPath, "lint", "--no-script", "--format=json"], {
    cwd: dir,
    stdout: "pipe",
    stderr: "pipe",
  })
  const [out, err] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  let results: readonly FileResult[]
  try {
    results = JSON.parse(out) as readonly FileResult[]
  } catch {
    throw new Error(`bun lint did not print JSON:\n${out}\n${err}`)
  }
  for (const { filePath, messages } of results) {
    const name = filePath.replaceAll("\\", "/").split("/").pop() as string
    reported.set(
      name,
      messages.map((m) => m.ruleId).filter((id) => id?.startsWith("bunny/") ?? true),
    )
  }
})
afterAll(() => rm(dir, { recursive: true, force: true }))

describe("@bunnyts/lint", () => {
  test("every rule has cases here, or its own file", () => {
    const tested = [...Object.keys(CASES), "import-boundaries"]
    expect(tested.sort()).toEqual(Object.keys(plugin.rules).sort())
  })

  for (const [rule, { bad, good }] of Object.entries(CASES)) {
    test.each(bad.map((code, i) => [i, code] as const))(`${rule} reports case %i`, (i) => {
      expect(reported.get(`${rule}.bad.${i}.ts`)).toEqual([`bunny/${rule}`])
    })
    test.each(good.map((code, i) => [i, code] as const))(`${rule} accepts case %i`, (i) => {
      expect(reported.get(`${rule}.good.${i}.ts`) ?? []).toEqual([])
    })
  }
})
