import type { Server, SQL } from "bun"
import { authenticate } from "../auth.ts"
import { MAX_FRAME_BYTES, WORKER_SUBPROTOCOL } from "../domain/worker-protocol.ts"
import { WarrenError } from "../errors.ts"
import { log } from "../telemetry.ts"
import type { Connection, HubOptions } from "../workers/hub.ts"
import { WorkerHub } from "../workers/hub.ts"
import { type AppDeps, createApp, MAX_BODY_BYTES } from "./app.ts"

export interface ServerOptions extends Omit<AppDeps, "hub"> {
  readonly host: string
  readonly port: number
  readonly hub?: Omit<HubOptions, "onEventAppended">
}

export interface WarrenServer extends AsyncDisposable {
  readonly port: number
  readonly hub: WorkerHub
}

const WORKER_PATH = "/v1/worker/connect"

/** HTTP API plus the worker WebSocket endpoint on one listener. */
export function startServer(o: ServerOptions): WarrenServer {
  const sql: SQL = o.sql
  const hub = new WorkerHub(sql, {
    ...o.hub,
    ...(o.onEventAppended !== undefined && { onEventAppended: o.onEventAppended }),
  })
  const app = createApp({ ...o, hub })

  const server: Server<{ workerId: string; conn?: Connection }> = Bun.serve({
    hostname: o.host,
    port: o.port,
    maxRequestBodySize: MAX_BODY_BYTES,
    async fetch(req, srv) {
      if (new URL(req.url).pathname !== WORKER_PATH) return app(req)
      // Authenticate before upgrading: an unauthenticated peer never gets a socket.
      try {
        const actor = await authenticate(sql, req)
        if (actor.kind !== "worker") throw new WarrenError(403, "forbidden", "worker actors only")
        const offered = (req.headers.get("sec-websocket-protocol") ?? "").split(",")
        if (!offered.some((p) => p.trim() === WORKER_SUBPROTOCOL)) {
          throw new WarrenError(400, "unsupported_protocol", `expected ${WORKER_SUBPROTOCOL}`)
        }
        const upgraded = srv.upgrade(req, {
          data: { workerId: actor.id },
          headers: { "sec-websocket-protocol": WORKER_SUBPROTOCOL },
        })
        return upgraded ? undefined : new Response("upgrade required", { status: 426 })
      } catch (err) {
        if (err instanceof WarrenError) {
          return Response.json(
            { error: { code: err.code, message: err.message } },
            { status: err.status },
          )
        }
        log("error", "worker upgrade failed", { error: (err as Error).name })
        return Response.json(
          { error: { code: "internal", message: "internal error" } },
          { status: 500 },
        )
      }
    },
    websocket: {
      maxPayloadLength: MAX_FRAME_BYTES,
      idleTimeout: 120,
      open(ws) {
        ws.data.conn = hub.open(ws.data.workerId, {
          send: (d) => ws.sendBinary(d),
          close: (code, reason) => ws.close(code, reason),
        })
      },
      message(ws, data) {
        if (typeof data === "string" || ws.data.conn === undefined) {
          ws.close(4400, "binary frames only")
          return
        }
        hub.message(ws.data.conn, data)
      },
      close(ws) {
        if (ws.data.conn !== undefined) void hub.close(ws.data.conn)
      },
    },
  })

  return {
    port: server.port!,
    hub,
    async [Symbol.asyncDispose]() {
      await hub[Symbol.asyncDispose]()
      await server.stop(true)
    },
  }
}
