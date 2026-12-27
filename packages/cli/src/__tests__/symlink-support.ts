/** Whether this process may create symlinks: on Windows that takes Developer Mode or elevation. */

import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

async function probe(): Promise<boolean> {
  const dir = await mkdtemp(join(tmpdir(), "bunny-symlink-probe-"))
  try {
    await writeFile(join(dir, "target"), "")
    await symlink(join(dir, "target"), join(dir, "link"))
    return true
  } catch {
    return false
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Tests that need a symlink skip that part when this is false, instead of failing on setup. */
export const canSymlink: boolean = await probe()
