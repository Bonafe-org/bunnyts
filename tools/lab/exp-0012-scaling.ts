#!/usr/bin/env bun
/** EXP-0012: slowest 1% of answers as connections and answer size grow. */

import { runExperiment } from "./experiment.ts"
import { save } from "./save.ts"
import { loadTrial, rawRequest, withServers } from "./servers.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 16)
const TRIAL_MS = Number(process.env.LAB_TRIAL_MS ?? 400)
const SEED = Number(process.env.LAB_SEED ?? 20261230)

const LEVELS = [
  { id: "connections-1", path: "/json", connections: 1 },
  { id: "connections-16", path: "/json", connections: 16 },
  { id: "connections-128", path: "/json", connections: 128 },
  { id: "connections-1024", path: "/json", connections: 1024 },
  { id: "answer-1kb", path: "/text/1024", connections: 64 },
  { id: "answer-32kb", path: "/text/32768", connections: 64 },
  { id: "answer-256kb", path: "/text/262144", connections: 64 },
] as const

await withServers(["bunny-minimal", "bunny-default", "bun-serve"], async (servers) => {
  for (const level of LEVELS) {
    // Opening the connections is part of a trial, and a thousand of them take a while.
    const trialMs = level.connections > 256 ? TRIAL_MS * 3 : TRIAL_MS
    const requests = [rawRequest({ method: "GET", path: level.path })]
    const record = await runExperiment({
      id: `EXP-0012-${level.id}`,
      title: `p99 latency for GET ${level.path} over ${level.connections} connections`,
      hypothesis:
        "BunnyTS's p99 stays within 25% of Bun.serve() at every level, with no failed answers.",
      unit: "µs",
      baseline: "bun-serve",
      variants: servers.map((server) => ({
        id: server.id,
        description: server.description,
        trial: async () => (await loadTrial(server, requests, trialMs, level.connections)).p99Us,
      })),
      blocks: BLOCKS,
      warmupTrials: 2,
      seed: SEED,
      parameters: { trialMs, connections: level.connections, path: level.path },
    })
    await save(record)
  }
})
