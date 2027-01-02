/** Compares one function in four languages, as libraries, as WebAssembly and as a program. */
import type { ExperimentInput } from "../../src/index.ts"

const sum = { symbol: "sum_squares", params: ["f64[]"], returns: "f64" } as const

export default {
  target: "./sum.ts#sumSquares",
  candidates: [
    { label: "Rust library", language: "rust", backend: "ffi", source: "./sum.rs", interface: sum },
    { label: "C library", language: "c", backend: "ffi", source: "./sum.c", interface: sum },
    {
      label: "Blood library",
      language: "blood",
      backend: "ffi",
      source: "./sum.blood",
      interface: sum,
    },
    {
      label: "C as WebAssembly",
      language: "c",
      backend: "wasm",
      source: "./sum.c",
      interface: sum,
    },
    {
      label: "Blood as WebAssembly",
      language: "blood",
      backend: "wasm",
      source: "./sum.blood",
      interface: sum,
    },
    { label: "Rust program", language: "rust", backend: "process", source: "./program.rs" },
    { label: "Blood program", language: "blood", backend: "process", source: "./program.blood" },
  ],
} satisfies ExperimentInput
