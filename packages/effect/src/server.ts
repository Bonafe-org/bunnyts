/** Scoped Effect server lifecycle primitives (`serveEffect`, `serverLayer`). */

import type { ListenOptions } from "@bunnyts/core"
import type { Server } from "bun"
import { Effect, Layer, type Scope } from "effect"
import { BunnyServer } from "./services.ts"
import type { ServeEffectTarget } from "./types.ts"

export { BunnyServer }

/** Run a `Bunny` or satisfied `EffectBunny` server as a scoped Effect resource. */
export function serveEffect(
  target: ServeEffectTarget,
  portOrOpts?: number | ListenOptions,
): Effect.Effect<Server<unknown> | undefined, never, Scope.Scope> {
  return Effect.acquireRelease(
    Effect.sync(() => {
      target.listen(portOrOpts)
      return target.server
    }),
    () => Effect.promise(() => target.close(true)),
  )
}

/** Expose a `Bunny` or satisfied `EffectBunny` server as a composable `Layer<BunnyServer>`. */
export function serverLayer(
  target: ServeEffectTarget,
  portOrOpts?: number | ListenOptions,
): Layer.Layer<BunnyServer, never, never> {
  return Layer.effect(BunnyServer, serveEffect(target, portOrOpts))
}
