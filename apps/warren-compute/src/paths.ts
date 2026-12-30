/** Keeps every path a request names inside a directory the operator authorised. */
import { realpath } from "node:fs/promises"
import { isAbsolute, relative, resolve, sep } from "node:path"
import { ComputeFailure, RelativePath } from "bunny-warren/compute"

/** True when `child` is `parent` or below it. Both must already be real paths. */
function isWithin(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel))
}

async function real(path: string): Promise<string | null> {
  try {
    return await realpath(path)
  } catch {
    return null
  }
}

/**
 * The real path of `root`, provided it is one of `allowed` or below one. Symbolic links
 * are followed first, so a link pointing outside does not get through.
 */
export async function resolveRoot(root: string, allowed: readonly string[]): Promise<string> {
  if (!isAbsolute(root) || root.includes("\0")) {
    throw new ComputeFailure("invalid_input", "root must be an absolute path")
  }
  const target = await real(root)
  if (target !== null) {
    for (const candidate of allowed) {
      const base = await real(candidate)
      if (base !== null && isWithin(base, target)) return target
    }
  }
  // One answer for "missing" and "not allowed": the difference would reveal what exists.
  throw new ComputeFailure("invalid_input", "root is not an authorised directory")
}

/**
 * The real path of `path` below `root` (already resolved), or null when nothing is there.
 * Refuses a path that leaves the root, whether by its text or through a symbolic link.
 */
export async function resolveInside(root: string, path: string): Promise<string | null> {
  if (!RelativePath.safeParse(path).success) {
    throw new ComputeFailure("invalid_input", "path must be relative to the root")
  }
  const target = await real(resolve(root, path))
  if (target === null) return null
  if (!isWithin(root, target)) {
    throw new ComputeFailure("invalid_input", "path leaves the root")
  }
  return target
}
