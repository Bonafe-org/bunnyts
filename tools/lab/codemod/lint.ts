/** EXP-0005 engine: the rule `bunny codemod` runs through `bun lint`, with its own edits applied. */

import { fileURLToPath } from "node:url"
import { transformSources } from "../../../packages/cli/src/codemods/edits.ts"

const RULE = "../../../packages/cli/src/codemods/hyper-to-bunny/rule.ts"

const files = new Map<string, string>()
for (const file of new Bun.Glob("*.tsx").scanSync({ cwd: "src", absolute: true })) {
  files.set(file, await Bun.file(file).text())
}
const { changed } = await transformSources(files, fileURLToPath(new URL(RULE, import.meta.url)), {
  alias: ["@hyper", "@bunnyts"],
  baseDir: ["src/hyper", "src/bunny"],
})
await Promise.all([...changed].map(([path, text]) => Bun.write(path, text)))
