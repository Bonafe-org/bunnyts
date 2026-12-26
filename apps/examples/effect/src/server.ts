import { BunnyServer, serverLayer } from "@bunnyts/effect"
import { Console, Effect } from "effect"
import { api } from "./app.ts"

/**
 * Pure Effect entry point — boots BunnyTS as a scoped `Layer<BunnyServer>`
 * and gracefully drains + disposes every Effect Layer resource on SIGINT/SIGTERM.
 */
const port = Number(Bun.env.PORT ?? 3000)

const ServerLive = serverLayer(api, { port, banner: true })

const main = Effect.gen(function* () {
  const srv = yield* BunnyServer
  yield* Console.log(`Effect Task API listening on http://localhost:${srv?.port ?? port}`)
  yield* Effect.never
}).pipe(Effect.provide(ServerLive))

await Effect.runPromise(main)
