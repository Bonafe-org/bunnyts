import { expect, test } from "bun:test"
import { residentBytes } from "../resident-memory.ts"

test("reads the memory of a running process on this platform", async () => {
  const bytes = await residentBytes(process.pid)
  expect(bytes).toBeGreaterThan(10 * 2 ** 20)
  expect(bytes).toBeLessThan(64 * 2 ** 30)
}, 20_000)

test("a process that doesn't exist uses nothing", async () => {
  expect(await residentBytes(2 ** 22 + 1)).toBe(0)
}, 20_000)
