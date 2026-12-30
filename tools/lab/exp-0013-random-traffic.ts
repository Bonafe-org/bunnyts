#!/usr/bin/env bun
/** EXP-0013: a Monte Carlo comparison over randomly drawn traffic, not one fixed route. */

import { seededRandom, shuffled } from "../../packages/cli/src/stats.ts"
import { runExperiment } from "./experiment.ts"
import { save } from "./save.ts"
import { SERVERS, VERSIONS, WORKLOADS, loadTrial, rawRequest, withServers } from "./servers.ts"

const BLOCKS = Number(process.env.LAB_BLOCKS ?? 60)
const TRIAL_MS = Number(process.env.LAB_TRIAL_MS ?? 250)
const SEED = Number(process.env.LAB_SEED ?? 20261230)
const REQUESTS_IN_MIX = 200

interface Traffic {
  readonly requests: readonly string[]
  readonly connections: number
}

/** Every value between the ends is as likely per doubling, so small ones are not crowded out. */
const logUniform = (random: () => number, low: number, high: number) =>
  Math.round(low * (high / low) ** random())

/** The same block number always draws the same traffic, so every server of a block gets it. */
function drawTraffic(block: number): Traffic {
  const random = seededRandom(SEED + block * 7919)
  const kinds = [...WORKLOADS.map((workload) => rawRequest(workload)), undefined]
  // Exponential weights that are then normalized: every split of the traffic is equally likely.
  const weights = kinds.map(() => -Math.log(1 - random()))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const requests = kinds.flatMap((request, i) =>
    Array.from(
      { length: Math.round(((weights[i] as number) / total) * REQUESTS_IN_MIX) },
      () =>
        request ?? rawRequest({ method: "GET", path: `/text/${logUniform(random, 100, 65_536)}` }),
    ),
  )
  return { requests: shuffled(requests, random), connections: logUniform(random, 1, 256) }
}

const METRICS = [
  {
    id: "cpu",
    title: "Server CPU per request under random traffic",
    unit: "µs CPU/request",
    value: (result: Awaited<ReturnType<typeof loadTrial>>) => result.cpuUsPerRequest,
  },
  {
    id: "p99",
    title: "Logarithm of p99 latency under random traffic",
    unit: "ln(µs)",
    // Traffic differs by orders of magnitude between blocks. A difference of logarithms is a ratio.
    value: (result: Awaited<ReturnType<typeof loadTrial>>) => Math.log(result.p99Us),
  },
]

await withServers(
  SERVERS.map((server) => server.id),
  async (servers) => {
    for (const metric of METRICS) {
      await save(
        await runExperiment({
          id: `EXP-0013-${metric.id}`,
          title: metric.title,
          hypothesis:
            "Over traffic drawn at random, BunnyTS with MINIMAL_SECURITY is not worse than Hono, " +
            "Elysia, or Fastify.",
          unit: metric.unit,
          baseline: "bunny-minimal",
          variants: servers.map((server) => ({
            id: server.id,
            description: server.description,
            trial: async (block) => {
              const { requests, connections } = drawTraffic(block)
              return metric.value(await loadTrial(server, requests, TRIAL_MS, connections))
            },
          })),
          blocks: BLOCKS,
          warmupTrials: 3,
          seed: SEED,
          parameters: {
            trialMs: TRIAL_MS,
            connections: "1 to 256, log-uniform",
            answerBytes: "100 to 65536, log-uniform",
            mix: "uniform over all splits between the workloads",
            ...VERSIONS,
          },
        }),
      )
    }
  },
)
