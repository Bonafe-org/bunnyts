#!/usr/bin/env bun
/** The `akasha` command. */
import { main } from "../src/cli/main.ts"

process.exitCode = await main(process.argv.slice(2))
