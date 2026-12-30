#!/usr/bin/env bun
/** EXP-0014: compile time, executable size, start time, and memory, against other frameworks. */

import { stat } from "node:fs/promises"
import { join } from "node:path"
import { type ExperimentDefinition, runExperiment } from "./experiment.ts"
import { save, timeCommand } from "./save.ts"
import { SERVERS, VERSIONS, withSources } from "./servers.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 12)
const SEED = Number(process.env.LAB_SEED ?? 20261230)
const REQUESTS = 5_000

/** Milliseconds from starting the program to its first answer, and its memory after some work. */
async function startOnce(command: readonly string[], cwd: string) {
  const started = Bun.nanoseconds()
  const { promise: port, resolve } = Promise.withResolvers<number>()
  let answer: (usage: { rssBytes: number }) => void = () => {}
  const child = Bun.spawn([...command], {
    cwd,
    env: { ...process.env, NODE_ENV: "production" },
    stdout: "ignore",
    stderr: "inherit",
    ipc: (message: { port?: number; rssBytes: number }) =>
      message.port === undefined ? answer(message) : resolve(message.port),
  })
  try {
    const url = `http://127.0.0.1:${await port}/json`
    await (await fetch(url)).text()
    const startMs = (Bun.nanoseconds() - started) / 1e6
    for (let i = 0; i < REQUESTS; i += 50) {
      await Promise.all(Array.from({ length: 50 }, async () => (await fetch(url)).text()))
    }
    const usage = new Promise<{ rssBytes: number }>((done) => {
      answer = done
    })
    child.send("usage")
    return { startMs, memoryMb: (await usage).rssBytes / 2 ** 20 }
  } finally {
    child.kill()
    await child.exited
  }
}

await withSources(
  SERVERS.map((server) => server.id),
  async (files, folder) => {
    const executable = (id: string) =>
      join(folder, process.platform === "win32" ? `${id}.exe` : `${id}.bin`)
    const compile = (id: string) =>
      timeCommand(
        [
          process.execPath,
          "compile",
          "--production",
          `--outfile=${executable(id)}`,
          files.get(id) as string,
        ],
        folder,
      )
    const common = {
      hypothesis:
        "A compiled BunnyTS app starts, uses memory, and takes up disk within 25% of Bun.serve() " +
        "alone, and not more than Hono, Elysia, or Fastify.",
      baseline: "bunny-minimal",
      warmupTrials: 1,
      seed: SEED,
      parameters: { requestsBeforeMemory: REQUESTS, ...VERSIONS },
    }
    const variants = (trial: (id: string) => Promise<number>): ExperimentDefinition["variants"] =>
      SERVERS.map(({ id, description }) => ({ id, description, trial: () => trial(id) }))

    await save(
      await runExperiment({
        ...common,
        id: "EXP-0014-compile",
        title: "Time of bun compile --production",
        unit: "ms",
        blocks: BLOCKS,
        variants: variants(compile),
      }),
    )
    await save(
      await runExperiment({
        ...common,
        id: "EXP-0014-size",
        title: "Size of the executable",
        unit: "MB",
        blocks: 2,
        variants: variants(async (id) => (await stat(executable(id))).size / 2 ** 20),
      }),
    )
    await save(
      await runExperiment({
        ...common,
        id: "EXP-0014-start",
        title: "Time from starting the executable to its first answer",
        unit: "ms",
        blocks: BLOCKS,
        variants: variants(async (id) => (await startOnce([executable(id)], folder)).startMs),
      }),
    )
    await save(
      await runExperiment({
        ...common,
        id: "EXP-0014-memory",
        title: `Resident memory after ${REQUESTS} requests`,
        unit: "MB",
        blocks: BLOCKS,
        variants: variants(async (id) => (await startOnce([executable(id)], folder)).memoryMb),
      }),
    )
  },
)
