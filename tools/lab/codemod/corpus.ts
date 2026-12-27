/**
 * Cases for EXP-0005: a file before and after moving from Hyper to BunnyTS.
 *
 * The task is the same for every engine: point `@hyper/*` imports at `@bunnyts/*` and rename what
 * they import, following each binding to its uses. Everything else must stay as it was, down to
 * the spacing, and what a file exports must keep its name.
 */

export interface Case {
  readonly name: string
  readonly input: string
  readonly expected: string
}

export const CORPUS: readonly Case[] = [
  {
    name: "class and type uses",
    input: `import { Hyper, type HyperError, ok } from "@hyper/core"

const app = new Hyper().get("/", () => ok({ up: true }))
const failed = (e: HyperError): app is Hyper => e instanceof Hyper
`,
    expected: `import { Bunny, type BunnyError, ok } from "@bunnyts/core"

const app = new Bunny().get("/", () => ok({ up: true }))
const failed = (e: BunnyError): app is Bunny => e instanceof Bunny
`,
  },
  {
    name: "shadowed name",
    input: `import { Hyper } from "@hyper/core"
export const app = new Hyper()
export const label = (Hyper: string) => Hyper.trim()
`,
    expected: `import { Bunny } from "@bunnyts/core"
export const app = new Bunny()
export const label = (Hyper: string) => Hyper.trim()
`,
  },
  {
    name: "shorthand property keeps its key",
    input: `import { hyperEnv } from "@hyper/env"
export const tools = { hyperEnv, other: 1 }
`,
    expected: `import { bunnyEnv } from "@bunnyts/env"
export const tools = { hyperEnv: bunnyEnv, other: 1 }
`,
  },
  {
    name: "aliased import",
    input: `import { Hyper as App } from "@hyper/core"
export const app = new App()
`,
    expected: `import { Bunny as App } from "@bunnyts/core"
export const app = new App()
`,
  },
  {
    name: "exports keep their names",
    input: `import { Hyper } from "@hyper/core"
export { HyperError } from "@hyper/core"
export { type HyperApp as App } from "@hyper/core"
export { Hyper }
`,
    expected: `import { Bunny } from "@bunnyts/core"
export { BunnyError as HyperError } from "@bunnyts/core"
export { type BunnyApp as App } from "@bunnyts/core"
export { Bunny as Hyper }
`,
  },
  {
    name: "namespace import",
    input: `import * as core from "@hyper/core"
export const app = new core.Hyper()
export type Failure = core.HyperError
export const other = { core: { Hyper: 1 } }.core.Hyper
`,
    expected: `import * as core from "@bunnyts/core"
export const app = new core.Bunny()
export type Failure = core.BunnyError
export const other = { core: { Hyper: 1 } }.core.Hyper
`,
  },
  {
    name: "third-party names",
    input: `import { HyperDX } from "@hyperdx/node"
import { HyperError } from "./errors.ts"
import { ok } from "@hyper/core"
HyperDX.init()
export const run = () => ok(new HyperError())
`,
    expected: `import { HyperDX } from "@hyperdx/node"
import { HyperError } from "./errors.ts"
import { ok } from "@bunnyts/core"
HyperDX.init()
export const run = () => ok(new HyperError())
`,
  },
  {
    name: "strings and comments",
    input: `// Hyper is what we used before. See @hyper/core.
import { ok } from "@hyper/core"
export const text = () => ok("Hyper is fast, import it from @hyper/core")
`,
    expected: `// Hyper is what we used before. See @hyper/core.
import { ok } from "@bunnyts/core"
export const text = () => ok("Hyper is fast, import it from @hyper/core")
`,
  },
  {
    name: "name already taken",
    input: `import { Hyper } from "@hyper/core"
class Bunny {}
export const app = new Hyper()
export const pet = new Bunny()
`,
    expected: `import { Bunny as Hyper } from "@bunnyts/core"
class Bunny {}
export const app = new Hyper()
export const pet = new Bunny()
`,
  },
  {
    name: "name taken in an inner scope",
    input: `import { Hyper } from "@hyper/core"
export const make = (Bunny: number) => [new Hyper(), Bunny]
`,
    expected: `import { Bunny as Hyper } from "@bunnyts/core"
export const make = (Bunny: number) => [new Hyper(), Bunny]
`,
  },
  {
    name: "dynamic import, import type, and module augmentation",
    input: `export const load = () => import("@hyper/core")
export type App = import("@hyper/core").Hyper
declare module "@hyper/core" {
  interface AppContext {
    readonly user?: string
  }
}
`,
    expected: `export const load = () => import("@bunnyts/core")
export type App = import("@bunnyts/core").Bunny
declare module "@bunnyts/core" {
  interface AppContext {
    readonly user?: string
  }
}
`,
  },
  {
    name: "property with the same name",
    input: `import { Hyper } from "@hyper/core"
const registry = { Hyper: 1 }
export const n = registry.Hyper
export const app = new Hyper()
`,
    expected: `import { Bunny } from "@bunnyts/core"
const registry = { Hyper: 1 }
export const n = registry.Hyper
export const app = new Bunny()
`,
  },
  {
    name: "unusual spacing, single quotes, and semicolons",
    input: `import {Hyper,ok} from '@hyper/core';

const table   = [ 1,2,
                  3,4 ];   // kept as typed

export default new Hyper( ).get( '/', ()=>ok( table ) );
`,
    expected: `import {Bunny,ok} from '@bunnyts/core';

const table   = [ 1,2,
                  3,4 ];   // kept as typed

export default new Bunny( ).get( '/', ()=>ok( table ) );
`,
  },
  {
    name: "already migrated",
    input: `import { Bunny, ok } from "@bunnyts/core"
export default new Bunny().get("/", () => ok("Hyper"))
`,
    expected: `import { Bunny, ok } from "@bunnyts/core"
export default new Bunny().get("/", () => ok("Hyper"))
`,
  },
  {
    name: "JSX",
    input: `import { HyperProvider } from "@hyper/client/react"
export const Root = () => <HyperProvider title="Hyper">Hyper</HyperProvider>
`,
    expected: `import { BunnyProvider } from "@bunnyts/client/react"
export const Root = () => <BunnyProvider title="Hyper">Hyper</BunnyProvider>
`,
  },
  {
    name: "code that lint rules would rewrite",
    input: `import { Hyper } from "@hyper/core"
let retries = 3
var strict = !!process.env.STRICT
export default strict ? new Hyper() : retries
`,
    expected: `import { Bunny } from "@bunnyts/core"
let retries = 3
var strict = !!process.env.STRICT
export default strict ? new Bunny() : retries
`,
  },
]
