/** Where the MDX sources live, whichever folder the process was started from. */
import { existsSync } from "node:fs"
import { join } from "node:path"

let root: string | undefined

/**
 * Next.js runs with the website as the working directory; `bun test` from the repository
 * root does not. Resolved on first use, not at import, so the importing order cannot matter.
 */
export function contentDir(section: "docs" | "learn"): string {
  if (!root) {
    const local = join(process.cwd(), "content")
    root = existsSync(join(local, "docs"))
      ? local
      : join(process.cwd(), "apps", "website", "content")
  }
  return join(root, section)
}
