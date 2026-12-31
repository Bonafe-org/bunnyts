import { afterEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  brotliCompressSync,
  brotliDecompressSync,
  gunzipSync,
  gzipSync,
  constants as zlib,
  zstdCompressSync,
  zstdDecompressSync,
} from "node:zlib"
import { compressDir } from "../commands/compress.ts"
import { canSymlink } from "./symlink-support.ts"

const BODY = "body { color: red }\n".repeat(200)
const dirs: string[] = []
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true })
})

async function project(files: Record<string, string | Uint8Array>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "bunny-compress-"))
  dirs.push(dir)
  for (const [path, body] of Object.entries(files)) {
    await mkdir(join(dir, path, ".."), { recursive: true })
    await writeFile(join(dir, path), body)
  }
  return dir
}

describe("bunny compress", () => {
  test("writes all three formats, and they decode to the original", async () => {
    const dir = await project({ "a.css": BODY, "deep/er/b.JS": BODY })
    const result = await compressDir(dir)
    expect(result.written).toHaveLength(6)
    for (const [ext, decode] of [
      [".zst", zstdDecompressSync],
      [".br", brotliDecompressSync],
      [".gz", gunzipSync],
    ] as const) {
      expect(decode(await readFile(join(dir, `a.css${ext}`))).toString()).toBe(BODY)
    }
    expect(result.smallestBytes).toBeLessThan(result.originalBytes)
  })

  test("skips images, hidden files, small files, symlinks, and its own output", async () => {
    const outside = await project({ "secret.txt": BODY })
    const dir = await project({
      "photo.png": BODY,
      ".env.json": BODY,
      ".git/config.txt": BODY,
      "small.css": "a{}",
    })
    if (canSymlink) {
      await symlink(join(outside, "secret.txt"), join(dir, "link.txt"))
      await symlink(outside, join(dir, "folder"))
    }
    expect((await compressDir(dir)).written).toEqual([])
    expect(await Bun.file(join(outside, "secret.txt.gz")).exists()).toBe(false)
  })

  test("a second run does nothing, and a changed file is compressed again", async () => {
    const dir = await project({ "a.css": BODY })
    await compressDir(dir)
    expect(await compressDir(dir)).toMatchObject({ written: [], upToDate: 3 })
    const changed = BODY.replaceAll("red", "blue")
    await writeFile(join(dir, "a.css"), changed)
    const later = new Date(Date.now() + 5000)
    await utimes(join(dir, "a.css"), later, later)
    expect((await compressDir(dir)).written).toHaveLength(3)
    expect(gunzipSync(await readFile(join(dir, "a.css.gz"))).toString()).toBe(changed)
  })

  test("removes outdated copies of files that no longer compress", async () => {
    const dir = await project({ "a.css": BODY })
    await compressDir(dir)
    await writeFile(join(dir, "a.css"), "a{}")
    await compressDir(dir)
    expect(await Bun.file(join(dir, "a.css.gz")).exists()).toBe(false)
  })

  test("many files at once give the bytes and totals of one at a time", async () => {
    const names = Array.from({ length: 40 }, (_, i) => `f${String(i).padStart(2, "0")}.css`)
    const bodyOf = (name: string): string =>
      `.${name.slice(0, 3)} { margin: ${name} }\n`.repeat(300)
    const dir = await project(Object.fromEntries(names.map((name) => [name, bodyOf(name)])))
    const result = await compressDir(dir)

    const encoders = [
      [
        ".zst",
        (b: Buffer) => zstdCompressSync(b, { params: { [zlib.ZSTD_c_compressionLevel]: 19 } }),
      ],
      [
        ".br",
        (b: Buffer) => brotliCompressSync(b, { params: { [zlib.BROTLI_PARAM_QUALITY]: 11 } }),
      ],
      [".gz", (b: Buffer) => gzipSync(b, { level: 9 })],
    ] as const
    let originalBytes = 0
    let smallestBytes = 0
    for (const name of names) {
      const body = Buffer.from(bodyOf(name))
      const sizes: number[] = []
      for (const [ext, encode] of encoders) {
        const expected = encode(body)
        expect((await readFile(join(dir, name + ext))).equals(expected)).toBe(true)
        sizes.push(expected.byteLength)
      }
      originalBytes += body.byteLength
      smallestBytes += Math.min(...sizes)
    }
    expect(result).toEqual({
      written: names.flatMap((name) => encoders.map(([ext]) => name + ext)).sort(),
      upToDate: 0,
      originalBytes,
      smallestBytes,
    })
    expect(await compressDir(dir)).toEqual({ ...result, written: [], upToDate: 120 })
  })

  test("with several linked copies, the first one in directory order is the one refused", async () => {
    const outside = await project({})
    const names = Array.from({ length: 40 }, (_, i) => `f${String(i).padStart(2, "0")}.css`)
    const dir = await project(Object.fromEntries(names.map((name) => [name, BODY])))
    // A junction needs no privilege on Windows, and `lstat` reports it as a link too.
    const type = process.platform === "win32" ? "junction" : "dir"
    const linked = ["f31.css.br", "f05.css.gz", "f17.css.zst"]
    for (const name of linked) await symlink(outside, join(dir, name), type)

    const order = (await readdir(dir)).filter((name) => names.includes(name))
    const first = linked
      .map((name) => ({ name, at: order.indexOf(name.slice(0, name.lastIndexOf("."))) }))
      .sort((a, b) => a.at - b.at)[0]!
    for (let run = 0; run < 3; run++) {
      await expect(compressDir(dir)).rejects.toThrow(
        `Refusing to write through symlinked compressed asset: ${first.name}`,
      )
    }
    expect(await readdir(outside)).toEqual([])
  })

  test("the command reports a missing or wrong directory", async () => {
    const bin = join(import.meta.dir, "../bin.ts")
    for (const args of [[], ["./nope"]]) {
      const p = Bun.spawnSync(["bun", bin, "compress", ...args, "--json"], { cwd: tmpdir() })
      expect(p.exitCode).toBe(2)
      expect(JSON.parse(p.stdout.toString())).toHaveProperty("error")
    }
  })
})
