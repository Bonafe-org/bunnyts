/**
 * Stands in for a native compute program in tests. The first argument picks how it
 * behaves; `ok` is an honest, separately written implementation of `content.hash`.
 */
import { createHash } from "node:crypto"
import { readFileSync, statSync } from "node:fs"
import { join } from "node:path"

const [mode = "ok", flag] = process.argv.slice(2)
const say = (value: unknown): void => void process.stdout.write(`${JSON.stringify(value)}\n`)

if (flag === "--capabilities") {
  if (mode === "probe-garbage") process.stdout.write("not json\n")
  else if (mode === "probe-old") say({ protocol: 0, version: "0", capabilities: [] })
  else if (mode === "probe-extra") {
    say({ protocol: 1, version: "fake-1", capabilities: ["content.hash", "made.up"] })
  } else say({ protocol: 1, version: "fake-1", capabilities: ["content.hash"] })
  process.exit(0)
}

const request = JSON.parse((await Bun.stdin.text()).trim()) as {
  id: string
  input: { root: string; paths: string[] }
  limits: { maxResults: number }
}
const { id } = request

switch (mode) {
  case "ok": {
    const listed = request.input.paths.slice(0, request.limits.maxResults)
    const files = listed.map((path) => {
      const full = join(request.input.root, path)
      let size: number
      try {
        const info = statSync(full)
        if (!info.isFile()) return { path, error: "not_a_file" }
        size = info.size
      } catch {
        return { path, error: "not_found" }
      }
      return {
        path,
        sha256: createHash("sha256").update(readFileSync(full)).digest("hex"),
        bytes: size,
      }
    })
    say({
      id,
      ok: true,
      output: { algorithm: "sha256", files },
      truncated: listed.length < request.input.paths.length,
    })
    break
  }
  case "garbage":
    process.stdout.write("<<< not json >>>\n")
    break
  case "two-lines":
    say({ id, ok: true, output: {}, truncated: false })
    say({ id, ok: true, output: {}, truncated: false })
    break
  case "wrong-id":
    say({ id: "someone-else", ok: true, output: {}, truncated: false })
    break
  case "extra-field":
    say({ id, ok: true, output: {}, truncated: false, surprise: 1 })
    break
  case "wrong-shape":
    say({ id, ok: true, output: { algorithm: "md5", files: [] }, truncated: false })
    break
  case "huge":
    for (let i = 0; i < 4096; i++) process.stdout.write("x".repeat(1024))
    break
  case "hang":
    await Bun.sleep(600_000)
    break
  case "crash":
    process.exit(3)
    break
  case "reports-invalid":
    say({ id, ok: false, code: "invalid_input", message: "no" })
    break
  case "claims-cancelled":
    say({ id, ok: false, code: "cancelled", message: "pretending" })
    break
  case "env":
    say({
      id,
      ok: true,
      output: {
        keys: Object.keys(process.env).sort(),
        path: process.env["PATH"] ?? null,
        cwd: process.cwd(),
      },
      truncated: false,
    })
    break
}
