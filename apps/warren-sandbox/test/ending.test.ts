import { expect, test } from "bun:test"
import { ending } from "../src/docker.ts"

test("a command killed for memory is reported so, even when the engine missed the kill", () => {
  expect(ending(true, 137)).toEqual({ outcome: "out_of_memory", exitCode: 137 })
  expect(ending(false, 137)).toEqual({ outcome: "out_of_memory", exitCode: 137 })
})

test("the engine's word is enough when a child was killed and the command went on", () => {
  expect(ending(true, 0)).toEqual({ outcome: "out_of_memory", exitCode: 0 })
})

test("any other exit is the command's own", () => {
  for (const code of [0, 1, 3, 126, 127, 134, 139, 143])
    expect(ending(false, code)).toEqual({ outcome: "exited", exitCode: code })
})
