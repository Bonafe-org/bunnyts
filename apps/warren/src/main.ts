import { SQL } from "bun"
import { ensureBootstrapAdmin } from "./bootstrap.ts"
import { loadConfig } from "./config.ts"
import { type Broker, openBroker } from "./events/broker.ts"
import { type Relay, startRelay } from "./events/relay.ts"
import { createApp, MAX_BODY_BYTES } from "./http/app.ts"
import { log } from "./telemetry.ts"

const config = loadConfig()
const sql = new SQL(config.databaseUrl)

if (config.bootstrapTokenSha256 !== undefined) {
  await ensureBootstrapAdmin(sql, config.bootstrapTokenSha256)
}

let broker: Broker | undefined
let relay: Relay | undefined

const server = Bun.serve({
  hostname: config.http.host,
  port: config.http.port,
  maxRequestBodySize: MAX_BODY_BYTES,
  fetch: createApp({
    sql,
    onEventAppended: () => relay?.wake(),
    brokerReady: () => broker !== undefined && !broker.nc.isClosed(),
  }),
})
log("info", "listening", { host: config.http.host, port: server.port })

// The API accepts events while the broker is down; they wait in the outbox.
const brokerUp = openBroker(config.nats).then((b) => {
  broker = b
  relay = startRelay(sql, b)
  log("info", "broker connected", { stream: b.stream })
})
brokerUp.catch((err: unknown) => {
  log("error", "broker setup failed", { error: (err as Error).name })
  process.exitCode = 1
  void shutdown()
})

let stopping = false
async function shutdown(): Promise<void> {
  if (stopping) return
  stopping = true
  await server.stop()
  await relay?.[Symbol.asyncDispose]()
  await broker?.[Symbol.asyncDispose]()
  await sql.close()
}
process.on("SIGINT", () => void shutdown())
process.on("SIGTERM", () => void shutdown())
