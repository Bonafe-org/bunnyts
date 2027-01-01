import type { Server, SQL } from "bun"
import { authenticate } from "../auth.ts"
import { MAX_FRAME_BYTES, WORKER_SUBPROTOCOL } from "../domain/worker-protocol.ts"
import { WarrenError } from "../errors.ts"
import { log } from "../telemetry.ts"
import type { Connection, HubOptions } from "../workers/hub.ts"
import { WorkerHub } from "../workers/hub.ts"
import { type AppDeps, createApp, MAX_BODY_BYTES } from "./app.ts"
import { createCors } from "./cors.ts"
import { errorResponse, UNKNOWN_ADDRESS } from "./shared.ts"
import {
  FailedAuthLimiter,
  RateLimiter,
  type RateOptions,
  type ThrottleOptions,
} from "./throttle.ts"

export interface ServerOptions extends Omit<AppDeps, "hub" | "authLimiter"> {
  readonly host: string
  readonly port: number
  /** PEM files; with them the listener serves HTTPS and WSS. */
  readonly tls?: { readonly certFile: string; readonly keyFile: string }
  /** Take the client address from the last `X-Forwarded-For` entry. See config.ts. */
  readonly trustedProxy?: boolean
  readonly throttle?: ThrottleOptions
  /** Origins of browser pages that may read responses. None by default. See cors.ts. */
  readonly corsOrigins?: readonly string[]
  /** Cap on all requests from one address. */
  readonly rate?: RateOptions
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
  const authLimiter = new FailedAuthLimiter(o.throttle)
  const rate = new RateLimiter(o.rate)
  const app = createApp({ ...o, hub, authLimiter })
  const cors = createCors(o.corsOrigins ?? [])

  function clientAddress(req: Request, srv: Server<unknown>): string {
    if (o.trustedProxy === true) {
      // The proxy appends the peer it saw, so only the last entry is its own word.
      const last = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim()
      if (last !== undefined && last !== "") return last
    }
    return srv.requestIP(req)?.address ?? UNKNOWN_ADDRESS
  }

  const server: Server<{ workerId: string; expiresAt: Date | null; conn?: Connection }> = Bun.serve(
    {
      hostname: o.host,
      port: o.port,
      maxRequestBodySize: MAX_BODY_BYTES,
      ...(o.tls !== undefined && {
        tls: { cert: Bun.file(o.tls.certFile), key: Bun.file(o.tls.keyFile) },
      }),
      async fetch(req, srv) {
        const address = clientAddress(req, srv)
        const pathname = new URL(req.url).pathname
        // Probes are exempt, so a flood from the probing address cannot hide the service.
        if (pathname !== "/healthz" && pathname !== "/readyz") {
          const verdict = rate.take(address)
          if (!verdict.allowed) {
            if (verdict.firstRefusal) log("warn", "rate limit reached", { address })
            const refused = errorResponse(
              new WarrenError(429, "rate_limited", "too many requests", verdict.retryAfterSeconds),
            )
            return pathname === WORKER_PATH ? refused : cors.apply(req, refused)
          }
        }
        // The worker socket is not for pages: a browser cannot send it a token.
        if (pathname !== WORKER_PATH) {
          return cors.preflight(req) ?? cors.apply(req, await app(req, address))
        }
        // Authenticate before upgrading: an unauthenticated peer never gets a socket.
        try {
          const actor = await authenticate(sql, req, { limiter: authLimiter, address })
          if (actor.kind !== "worker" || actor.execution !== undefined) {
            throw new WarrenError(403, "forbidden", "worker actors only")
          }
          const offered = (req.headers.get("sec-websocket-protocol") ?? "").split(",")
          if (!offered.some((p) => p.trim() === WORKER_SUBPROTOCOL)) {
            throw new WarrenError(400, "unsupported_protocol", `expected ${WORKER_SUBPROTOCOL}`)
          }
          const upgraded = srv.upgrade(req, {
            data: { workerId: actor.id, expiresAt: actor.tokenExpiresAt ?? null },
            headers: { "sec-websocket-protocol": WORKER_SUBPROTOCOL },
          })
          return upgraded ? undefined : new Response("upgrade required", { status: 426 })
        } catch (err) {
          if (err instanceof WarrenError) {
            return errorResponse(err)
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
          ws.data.conn = hub.open(
            ws.data.workerId,
            {
              send: (d) => ws.sendBinary(d),
              close: (code, reason) => ws.close(code, reason),
            },
            ws.data.expiresAt,
          )
        },
        message(ws, data) {
          if (typeof data === "string" || ws.data.conn === undefined) {
            ws.close(4400, "binary frames only")
            return
          }
          hub.message(ws.data.conn, data)
        },
        close(ws, code) {
          if (ws.data.conn !== undefined) void hub.close(ws.data.conn, code)
        },
      },
    },
  )

  return {
    port: server.port!,
    hub,
    async [Symbol.asyncDispose]() {
      await hub[Symbol.asyncDispose]()
      await server.stop(true)
    },
  }
}
