#!/usr/bin/env bun
/** EXP-0011: server CPU time per request on seven kinds of route, against other frameworks. */

import { runExperiment } from "./experiment.ts"
import { save } from "./save.ts"
import { SERVERS, VERSIONS, WORKLOADS, loadTrial, rawRequest, withServers } from "./servers.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 16)
const TRIAL_MS = Number(process.env.LAB_TRIAL_MS ?? 300)
const CONNECTIONS = Number(process.env.LAB_CONNECTIONS ?? 64)
const SEED = Number(process.env.LAB_SEED ?? 20261230)

await withServers(
  SERVERS.map((server) => server.id),
  async (servers) => {
    for (const workload of WORKLOADS) {
      const requests = [rawRequest(workload)]
      await save(
        await runExperiment({
          id: `EXP-0011-${workload.id}`,
          title: `Server CPU per request: ${workload.description}`,
          hypothesis:
            "BunnyTS with MINIMAL_SECURITY spends no more CPU per request than Hono, Elysia, or " +
            "Fastify, and at most 25% more than Bun.serve().",
          unit: "µs CPU/request",
          baseline: "bunny-minimal",
          variants: servers.map((server) => ({
            id: server.id,
            description: server.description,
            trial: async () =>
              (await loadTrial(server, requests, TRIAL_MS, CONNECTIONS)).cpuUsPerRequest,
          })),
          blocks: BLOCKS,
          warmupTrials: 3,
          seed: SEED,
          parameters: { trialMs: TRIAL_MS, connections: CONNECTIONS, ...VERSIONS },
        }),
      )
    }
  },
)
