/** EXP-0005 engine: find and replace, with no knowledge of the language. */

import { newName } from "./names.ts"

for (const file of new Bun.Glob("*.tsx").scanSync({ cwd: "src", absolute: true })) {
  const before = await Bun.file(file).text()
  const after = before
    .replaceAll("@hyper/", "@bunnyts/")
    .replace(/\b[A-Za-z_]*(?:[Hh]yper|HYPER)[A-Za-z_]*\b/g, newName)
  if (after !== before) await Bun.write(file, after)
}
