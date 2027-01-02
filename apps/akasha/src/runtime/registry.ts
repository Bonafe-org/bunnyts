/** Picks the adapter for an implementation, and reports what can run on this machine. */
import { AkashaError } from "../errors.ts"
import type { AdapterStatus, RuntimeAdapter, RuntimeTarget } from "./adapter.ts"
import { HostAdapter } from "./host-adapter.ts"
import { ProgramAdapter } from "./program-adapter.ts"
import { type Compiler, findCompiler, type ToolchainStatus } from "./toolchains.ts"

export class RuntimeRegistry {
  readonly #adapters: readonly RuntimeAdapter[]

  constructor(
    adapters: readonly RuntimeAdapter[] = [
      new HostAdapter("bun"),
      new HostAdapter("ffi"),
      new HostAdapter("wasm"),
      new ProgramAdapter(),
    ],
  ) {
    this.#adapters = adapters
  }

  for(target: RuntimeTarget): RuntimeAdapter {
    const adapter = this.#adapters.find((a) => a.supports(target))
    if (adapter === undefined) {
      throw new AkashaError(
        "unsupported",
        `no adapter runs ${target.language} as ${target.backend}`,
      )
    }
    return adapter
  }

  async status(): Promise<{
    readonly adapters: Readonly<Record<string, AdapterStatus>>
    readonly compilers: Readonly<Record<Compiler, ToolchainStatus>>
  }> {
    const adapters = await Promise.all(
      this.#adapters.map(async (a) => [a.id, await a.probe()] as const),
    )
    const [rustc, clang, blood] = await Promise.all([
      findCompiler("rustc"),
      findCompiler("clang"),
      findCompiler("blood"),
    ])
    return { adapters: Object.fromEntries(adapters), compilers: { rustc, clang, blood } }
  }
}
