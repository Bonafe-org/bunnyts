import { pruneExecutionTokens } from "./auth.ts"
import { ensureBootstrapAdmin } from "./bootstrap.ts"
import { openDatabase } from "./db/connect.ts"
import { loadConfig } from "./config.ts"
import { type Broker, openBroker } from "./events/broker.ts"
import { type Relay, startRelay } from "./events/relay.ts"
import { type Forwarder, startForwarder, type Upstream } from "./governor/federation.ts"
import { pruneAdmissions } from "./governor/scheduler.ts"
import { prune } from "./retention.ts"
import { startServer } from "./http/server.ts"
import { log } from "./telemetry.ts"
import { createGithubVerifier } from "./github.ts"

const config = loadConfig()
const sql = openDatabase(config)

if (config.bootstrapTokenSha256 !== undefined) {
  await ensureBootstrapAdmin(sql, config.bootstrapTokenSha256)
}

let broker: Broker | undefined
let relay: Relay | undefined
const upstream: Upstream | undefined =
  config.upstream === undefined
    ? undefined
    : { baseUrl: config.upstream.url, token: config.upstream.token }
const forwarder: Forwarder | undefined =
  upstream === undefined ? undefined : startForwarder(sql, upstream)

const server = startServer({
  sql,
  host: config.http.host,
  port: config.http.port,
  ...(config.http.tls !== undefined && { tls: config.http.tls }),
  trustedProxy: config.http.trustedProxy,
  rate: { perMinute: config.http.ratePerMinute },
  executionRepositoryRead: config.http.executionRepositoryRead,
  executionProposeKinds: config.http.executionProposeKinds,
  corsOrigins: config.http.corsOrigins,
  github: {
    verify: createGithubVerifier(config.github.apiUrl),
    required: config.github.required,
  },
  onEventAppended: () => relay?.wake(),
  ...(upstream !== undefined && { upstream, onUpstreamQueued: () => forwarder?.wake() }),
  brokerReady: () => broker !== undefined && !broker.nc.isClosed(),
})
log("info", "listening", {
  host: config.http.host,
  port: server.port,
  tls: config.http.tls !== undefined,
  trustedProxy: config.http.trustedProxy,
  corsOrigins: config.http.corsOrigins.length,
  githubIdentity: config.github.required ? "required" : "optional",
})

// The API accepts events while the broker is down; they wait in the outbox.
const brokerUp = openBroker({ ...config.nats, maxAgeDays: config.retention.eventDays }).then(
  (b) => {
    broker = b
    relay = startRelay(sql, b)
    log("info", "broker connected", { stream: b.stream })
  },
)
brokerUp.catch((err: unknown) => {
  log("error", "broker setup failed", { error: (err as Error).name })
  process.exitCode = 1
  void shutdown()
})

// Admissions only matter for a minute; keep the table small.
const pruning = setInterval(() => {
  pruneAdmissions(sql).catch((err: unknown) =>
    log("warn", "admission pruning failed", { error: (err as Error).name }),
  )
  pruneExecutionTokens(sql).catch((err: unknown) =>
    log("warn", "execution token pruning failed", { error: (err as Error).name }),
  )
}, 300_000)

// Retention: once at start, then hourly.
function applyRetention(): void {
  prune(sql, config.retention).then(
    (n) => {
      if (n.events + n.processed + n.audit > 0) log("info", "retention applied", { ...n })
    },
    (err: unknown) => log("warn", "retention failed", { error: (err as Error).name }),
  )
}
applyRetention()
const retaining = setInterval(applyRetention, 3_600_000)

let stopping = false
async function shutdown(): Promise<void> {
  if (stopping) return
  stopping = true
  clearInterval(pruning)
  clearInterval(retaining)
  await server[Symbol.asyncDispose]()
  await forwarder?.[Symbol.asyncDispose]()
  await relay?.[Symbol.asyncDispose]()
  await broker?.[Symbol.asyncDispose]()
  await sql.close()
}
process.on("SIGINT", () => void shutdown())
process.on("SIGTERM", () => void shutdown())
