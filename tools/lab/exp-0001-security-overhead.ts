#!/usr/bin/env bun
/** EXP-0001: per-request cost of the default security settings, measured in-process. */

import { resolve } from "node:path"
import { MINIMAL_SECURITY, app, route } from "../../packages/core/src/index.ts"
import { type Variant, printRecord, runExperiment, writeRecord } from "./experiment.ts"

const REQUESTS_PER_TRIAL = Number(process.env.LAB_REQUESTS ?? 20_000)
const BLOCKS = Number(process.env.LAB_BLOCKS ?? 40)
const SEED = Number(process.env.LAB_SEED ?? 20261227)
const URL = "http://localhost/json"

const routes = () => [route.get("/json").handle(() => ({ message: "Hello, World!" }))]
const secure = app({ routes: routes() })
const minimal = app({ security: MINIMAL_SECURITY, routes: routes() })

/** Nanoseconds per request over one batch of sequential `app.fetch()` calls. */
function variant(id: string, description: string, target: typeof secure): Variant {
  return {
    id,
    description,
    trial: async () => {
      const started = Bun.nanoseconds()
      for (let i = 0; i < REQUESTS_PER_TRIAL; i++) {
        const response = await target.fetch(new Request(URL))
        if (response.status !== 200) throw new Error(`${id}: unexpected status ${response.status}`)
      }
      return (Bun.nanoseconds() - started) / REQUESTS_PER_TRIAL
    },
  }
}

const record = await runExperiment({
  id: "EXP-0001",
  title: "Per-request cost of default security on GET /json",
  hypothesis:
    "The default security settings add a measurable per-request cost over MINIMAL_SECURITY " +
    "on a trivial JSON route dispatched through app.fetch().",
  unit: "ns/request",
  baseline: "minimal",
  variants: [
    variant("minimal", "app({ security: MINIMAL_SECURITY })", minimal),
    variant("default", "app() with default security", secure),
  ],
  blocks: BLOCKS,
  warmupTrials: 3,
  seed: SEED,
  parameters: {
    requestsPerTrial: REQUESTS_PER_TRIAL,
    route: "GET /json",
    dispatch: "app.fetch(), in-process, sequential",
    mode: "JIT",
  },
})

printRecord(record)
// LAB_OUT redirects the record, so scheduled runs never rewrite the committed one.
const out = process.env.LAB_OUT
  ? resolve(process.env.LAB_OUT, "EXP-0001.json")
  : resolve(import.meta.dir, "../../docs/experiments/results/EXP-0001.json")
await writeRecord(record, out)
console.log(`wrote ${out}`)
