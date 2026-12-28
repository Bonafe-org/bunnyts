#!/usr/bin/env bun
/** EXP-0007: type-check time of the inferred client as the number of routes grows. */

import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type Variant, runExperiment } from "./experiment.ts"
import { ROOT, save, timeCommand } from "./save.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 12)
const SEED = Number(process.env.LAB_SEED ?? 20261227)
const SIZES = [50, 200, 1000]
const PER_GROUP = 10
const VALIBOT = Bun.resolveSync("valibot", join(ROOT, "packages/openapi-valibot"))
  .replaceAll("\\", "/")
  .replace(/\/dist\/.*$/, "")

const work = await mkdtemp(join(tmpdir(), "bunny-exp-0007-"))

/** `routes` routes in groups of ten. Half take a body and a path parameter. */
function router(routes: number): string {
  const groups = Array.from({ length: routes / PER_GROUP }, (_, g) => {
    const items = Array.from({ length: PER_GROUP }, (_, r) =>
      r % 2 === 0
        ? `    r${r}: route.get("/g${g}/r${r}").handle(() => ok({ id: "x", n${r}: ${g} })),`
        : `    r${r}: route.post("/g${g}/r${r}/:id").body(Body).handle(({ body, params }) => ok({ id: params.id, title: body.title, n${r}: ${g} })),`,
    )
    return `  g${g}: {\n${items.join("\n")}\n  },`
  })
  return `import { ok, route } from "@bunnyts/core"
import * as v from "valibot"
const Body = v.object({ title: v.string() })
export const router = {
${groups.join("\n")}
}
`
}

/** Calls one route of every group and uses its result, as an app would. */
function usage(routes: number): string {
  const calls = Array.from(
    { length: routes / PER_GROUP },
    (_, g) => `  const a${g}: number = (await api.g${g}.r0()).n0
  const b${g}: string = (await api.g${g}.r1({ params: { id: "x" }, body: { title: "t" } })).title
  void [a${g}, b${g}]`,
  )
  return `import { createTypedClient, fetchTransport } from "@bunnyts/client"
import type { router } from "./router.ts"
const api = createTypedClient<typeof router>(fetchTransport({ baseUrl: "http://x" }), {} as never)
export async function use() {
${calls.join("\n")}
}
`
}

async function project(name: string, files: Readonly<Record<string, string>>): Promise<string> {
  const cwd = join(work, name)
  const packages = join(ROOT, "packages").replaceAll("\\", "/")
  const tsconfig = {
    extends: join(ROOT, "tsconfig.base.json").replaceAll("\\", "/"),
    compilerOptions: {
      noEmit: true,
      incremental: false,
      composite: false,
      declaration: false,
      isolatedDeclarations: false,
      types: [`${ROOT.replaceAll("\\", "/")}/node_modules/@types/bun`],
      paths: {
        "@bunnyts/*": [`${packages}/*/src/index.ts`],
        valibot: [VALIBOT],
      },
    },
    include: ["*.ts"],
  }
  await Bun.write(join(cwd, "tsconfig.json"), JSON.stringify(tsconfig))
  await Bun.write(join(cwd, "package.json"), `{"private":true,"type":"module"}`)
  for (const [path, text] of Object.entries(files)) await Bun.write(join(cwd, path), text)
  return cwd
}

try {
  const check = (cwd: string) => timeCommand([process.execPath, "check", "--no-script"], cwd)
  const variants: Variant[] = []
  for (const size of SIZES) {
    const server = await project(`server-${size}`, { "router.ts": router(size) })
    const both = await project(`client-${size}`, {
      "router.ts": router(size),
      "use.ts": usage(size),
    })
    // The client must really be typed, or this would measure nothing.
    const wrong = await project(`wrong-${size}`, {
      "router.ts": router(size),
      "use.ts": usage(size).replace("a0: number", "a0: string"),
    })
    const errors = Bun.spawnSync([process.execPath, "check", "--no-script"], { cwd: wrong })
    const text = `${errors.stdout}${errors.stderr}`
    if (!text.includes("TS2322") || !text.includes("Found 1 error")) {
      throw new Error(`expected one type error, got:\n${text}`)
    }
    variants.push(
      {
        id: `server-${size}`,
        description: `${size} routes, no client`,
        trial: () => check(server),
      },
      {
        id: `client-${size}`,
        description: `${size} routes and a client that calls ${(size / PER_GROUP) * 2} of them`,
        trial: () => check(both),
      },
    )
  }
  await save(
    await runExperiment({
      id: "EXP-0007",
      title: "Type-check time as routes grow, with and without the inferred client",
      hypothesis: "Time grows no faster than the number of routes, and 1000 routes stay under 5 s.",
      unit: "ms",
      baseline: "server-50",
      variants,
      blocks: BLOCKS,
      warmupTrials: 1,
      seed: SEED,
      parameters: { routesPerGroup: PER_GROUP, checker: "bun check" },
    }),
  )
} finally {
  await rm(work, { recursive: true, force: true, maxRetries: 10 })
}
