/** The codemods `bunny codemod` can run. */

import { planHyperToBunny } from "./hyper-to-bunny/index.ts"

export interface CodemodPlan {
  /** Contents to write, by the path the file has before any move. */
  readonly writes: ReadonlyMap<string, string>
  /** Files and folders to rename, after the writes. */
  readonly moves: readonly { readonly from: string; readonly to: string }[]
  /** What the codemod can't decide or do, for a person to read. */
  readonly notes: readonly string[]
  /** Files it could not read, left alone. */
  readonly failed: readonly { readonly path: string; readonly message: string }[]
}

export interface Codemod {
  readonly summary: string
  /** Works out every change without making any. */
  readonly plan: (cwd: string) => Promise<CodemodPlan>
}

export const CODEMODS: Readonly<Record<string, Codemod>> = {
  "hyper-to-bunny": {
    summary: "Move a Hyper app to BunnyTS: imports, names, project files",
    plan: planHyperToBunny,
  },
}
