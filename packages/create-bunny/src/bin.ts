#!/usr/bin/env bun
/** `bun create bunny [name]` runs `create-bunnyts` of the same version with the same arguments. */

import { spawn } from "node:child_process"
import { VERSION } from "./index.ts"

const child = spawn("bunx", [`create-bunnyts@${VERSION}`, ...process.argv.slice(2)], {
  stdio: "inherit",
})
child.on("exit", (code) => process.exit(code ?? 1))
child.on("error", (err) => {
  console.error(`error: failed to run create-bunnyts: ${err.message}`)
  process.exit(1)
})
