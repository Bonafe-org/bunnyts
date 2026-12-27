/** Per-route Effect primitives: `effectHandler` and the `effectRoute` fluent builder. */

import {
  type AppContext,
  BODY_RUNTIME,
  type BunFileLike,
  type HandlerCtx,
  type HandlerReturn,
  type HttpMethod,
  type InternalHandlerCtx,
  type Middleware,
  type PathParams,
  type Route,
  RouteBuilder,
  type RouteExample,
  type RouteHandler,
  type RouteMeta,
  type StandardSchemaV1,
  type TypedRoute,
} from "@bunnyts/core"
import { Context, Effect, Layer, type ManagedRuntime } from "effect"
import {
  type DeclaresHttpError,
  type FailureResponse,
  withProjectedErrors,
} from "./error-contract.ts"
import type { EffectErrorMap, EffectErrorMapper, EffectErrorResult } from "./errors.ts"
import { type EffectMiddleware, applyMixedMiddleware, normalizeEffectFn } from "./middleware.ts"
import {
  type EffectRouteMeta,
  EffectRuntimeHolder,
  type RunEffectOptions,
  getActiveEffectEnv,
  getActiveFiberContext,
  getEmptyRuntimeHolder,
  mergeRunOpts,
  runEffectFast,
  runEffectWithContext,
  runEffectWithMergedHolder,
  setEffectRouteMeta,
} from "./runtime.ts"
import {
  type EffectOrStandardSchema,
  type InferEffectOrStandard,
  convertSchemaRecord,
  toStandardSchema,
} from "./schema.ts"
import type { BunnyRequestServices } from "./services.ts"

/** Plain BunnyTS return excluding `Effect` and `Generator` values so unyielded Effects fail to compile. */
export type NonEffectHandlerReturn =
  | Response
  | BunFileLike
  | (object & {
      readonly [Effect.TypeId]?: never
      readonly [Symbol.iterator]?: never
    })
  | string
  | number
  | boolean
  | null
  | ReadableStream
  | AsyncIterable<string | Uint8Array>
  | undefined

/** Native `function*` generator return accepted by Effect route handlers. */
export type EffectGeneratorReturn<R = never, E = unknown, A = NonEffectHandlerReturn> = Generator<
  Effect.Effect<any, E, R | BunnyRequestServices>,
  A,
  any
>

/** Return type accepted by Effect-aware BunnyTS route handlers (`Effect`, `function*`, or plain). */
export type EffectHandlerReturn<R = never> =
  | Effect.Effect<NonEffectHandlerReturn, unknown, R | BunnyRequestServices>
  | EffectGeneratorReturn<R, unknown, NonEffectHandlerReturn>
  | NonEffectHandlerReturn
  | Promise<NonEffectHandlerReturn>

/** Extract the typed error channel `E` from any handler return (`Effect`, `function*`, or plain). */
export type ExtractHandlerError<Ret> =
  Ret extends Effect.Effect<any, infer E, any>
    ? E
    : Ret extends Generator<infer Eff, any, any>
      ? [Eff] extends [never]
        ? never
        : Eff extends Effect.Effect<any, infer E, any>
          ? E
          : never
      : never

/** What a handler resolves to: the success of its `Effect`, the return of its `function*`, or its plain value. */
export type HandlerSuccess<Ret> =
  Ret extends Effect.Effect<infer A, any, any>
    ? A
    : Ret extends Generator<any, infer A, any>
      ? A
      : Awaited<Ret>

/** Options for `effectHandler(...)`. */
export interface EffectHandlerOptions<R = never, E = unknown> extends RunEffectOptions {
  readonly layer?: Layer.Layer<R, E, never> | undefined
  readonly runtime?: ManagedRuntime.ManagedRuntime<R, E> | undefined
}

/** Wrap a single `function*` or `Effect`-returning handler for use on a plain BunnyTS app. */
export function effectHandler<
  Ctx extends HandlerCtx<any, any, any, any, any> = HandlerCtx,
  R = never,
  ELayer = never,
>(
  fn: (
    ctx: Ctx,
  ) =>
    | Effect.Effect<HandlerReturn, unknown, R | BunnyRequestServices>
    | EffectGeneratorReturn<R, unknown, HandlerReturn>,
  opts: EffectHandlerOptions<R, ELayer> = {},
): (ctx: Ctx) => HandlerReturn | Promise<HandlerReturn> {
  const holder =
    opts.runtime !== undefined || opts.layer !== undefined
      ? new EffectRuntimeHolder<R>({
          ...(opts.runtime !== undefined && { runtime: opts.runtime }),
          ...(opts.layer !== undefined && { layer: opts.layer }),
        })
      : (getEmptyRuntimeHolder() as unknown as EffectRuntimeHolder<R>)

  const normalized = normalizeEffectFn<[Ctx], Effect.Effect<HandlerReturn, unknown, unknown>>(fn)

  return (ctx: Ctx): HandlerReturn | Promise<HandlerReturn> => {
    const eff = normalized(ctx)
    return runEffectFast(eff, holder, ctx as unknown as InternalHandlerCtx, opts)
  }
}

interface EffectRouteBuilderState<R> {
  readonly params?: StandardSchemaV1 | undefined
  readonly query?: StandardSchemaV1 | undefined
  readonly body?: StandardSchemaV1 | undefined
  readonly headers?: StandardSchemaV1 | undefined
  readonly meta: RouteMeta
  readonly middleware: readonly (Middleware | EffectMiddleware)[]
  readonly throws?: Record<number, StandardSchemaV1> | undefined
  readonly errors?: Record<string, StandardSchemaV1> | undefined
  readonly layer?: Layer.Layer<R, unknown, never> | undefined
  readonly errorMap: Record<string, EffectErrorMapper<any>>
  readonly onError?:
    ((error: unknown, ctx: InternalHandlerCtx) => EffectErrorResult | undefined) | undefined
  readonly onDefect?:
    ((defect: unknown, ctx: InternalHandlerCtx) => EffectErrorResult | undefined) | undefined
  readonly trace?: boolean | undefined
}

/** Effect-native fluent route builder mirroring `@bunnyts/core`'s `RouteBuilder`. */
export class EffectRouteBuilder<
  M extends HttpMethod = HttpMethod,
  Params = unknown,
  Query = unknown,
  Body = unknown,
  HeadersT = unknown,
  R = never,
  /** The typed error responses declared with `.fails()`, recorded in the route's type. */
  Fails = never,
> {
  readonly #method: M
  readonly #path: string
  readonly #state: EffectRouteBuilderState<R>

  constructor(
    method: M,
    path: string,
    state: EffectRouteBuilderState<R> = {
      meta: {},
      middleware: [],
      errorMap: {},
    },
  ) {
    this.#method = method
    this.#path = path
    this.#state = state
  }

  params<S extends EffectOrStandardSchema>(
    schema: S,
  ): EffectRouteBuilder<M, InferEffectOrStandard<S, Params>, Query, Body, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      params: toStandardSchema(schema),
    })
  }

  query<S extends EffectOrStandardSchema>(
    schema: S,
  ): EffectRouteBuilder<M, Params, InferEffectOrStandard<S, Query>, Body, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      query: toStandardSchema(schema),
    })
  }

  body<S extends EffectOrStandardSchema>(
    schema: S,
  ): EffectRouteBuilder<M, Params, Query, InferEffectOrStandard<S, Body>, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      body: toStandardSchema(schema),
    })
  }

  headers<S extends EffectOrStandardSchema>(
    schema: S,
  ): EffectRouteBuilder<M, Params, Query, Body, InferEffectOrStandard<S, HeadersT>, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      headers: toStandardSchema(schema),
    })
  }

  meta(meta: RouteMeta): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      meta: { ...this.#state.meta, ...meta },
    })
  }

  example(ex: RouteExample): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      meta: { ...this.#state.meta, examples: [...(this.#state.meta.examples ?? []), ex] },
    })
  }

  timeout(ms: number): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R, Fails> {
    if (!Number.isFinite(ms) || ms < 0) {
      throw new Error(
        `effectRoute.timeout(${ms}): must be a non-negative finite number of milliseconds`,
      )
    }
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      meta: { ...this.#state.meta, timeoutMs: ms },
    })
  }

  throws(
    map: Record<number, EffectOrStandardSchema>,
  ): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      throws: convertSchemaRecord(map, this.#state.throws),
    })
  }

  errors(
    map: Record<string, EffectOrStandardSchema>,
  ): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      errors: convertSchemaRecord(map, this.#state.errors),
    })
  }

  /**
   * Name the `TaggedHttpError` classes this route can fail with. Each one's default status and
   * code is added to `throws` and `errors`, so OpenAPI and typed clients describe it. A status
   * or code declared with `.throws()` / `.errors()` keeps its own schema. The route's type
   * records them too, so `createTypedClient` and `createEffectClient` type each failure.
   */
  fails<const Declared extends readonly DeclaresHttpError[]>(
    ...declared: Declared
  ): EffectRouteBuilder<
    M,
    Params,
    Query,
    Body,
    HeadersT,
    R,
    Fails | FailureResponse<Declared[number]>
  > {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      ...withProjectedErrors(declared, this.#state),
    })
  }

  /** Declare Effect services (`RReq`) provided by the parent app's Layer when mounted. */
  require<RReq>(): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R | RReq, Fails> {
    return this as unknown as EffectRouteBuilder<M, Params, Query, Body, HeadersT, R | RReq, Fails>
  }

  /** Provide a Layer to this route, widening its available Effect services `R`. */
  provide<ROut, EOut, RIn extends R>(
    layer: Layer.Layer<ROut, EOut, RIn>,
  ): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R | ROut, Fails> {
    const current = (this.#state.layer ?? Layer.empty) as Layer.Layer<R, unknown, never>
    const combined = Layer.provideMerge(
      layer as unknown as Layer.Layer<ROut, unknown, R>,
      current,
    ) as unknown as Layer.Layer<R | ROut, unknown, never>
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...(this.#state as unknown as EffectRouteBuilderState<R | ROut>),
      layer: combined,
    })
  }

  /** Provide a single Effect `Context.Service` to this route. */
  provideService<I, S>(
    service: Context.Service<I, S>,
    impl: S,
  ): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R | I, Fails> {
    return this.provide(Layer.succeed(service, impl))
  }

  /** Map a tagged Effect error (`_tag`) to an HTTP response / status / BunnyError. */
  catchTag<const Tag extends string, E = unknown>(
    tag: Tag,
    mapper: EffectErrorMapper<E>,
  ): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      errorMap: { ...this.#state.errorMap, [tag]: mapper },
    })
  }

  /** Map multiple tagged Effect errors at once. */
  catchTags(map: EffectErrorMap): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      errorMap: { ...this.#state.errorMap, ...map },
    })
  }

  /** Register a fallback Effect error mapper for this route. */
  catchError(
    mapper: (error: unknown, ctx: InternalHandlerCtx) => EffectErrorResult | undefined,
  ): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      onError: mapper,
    })
  }

  /** Register a defect mapper for this route. */
  catchDefect(
    mapper: (defect: unknown, ctx: InternalHandlerCtx) => EffectErrorResult | undefined,
  ): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      onDefect: mapper,
    })
  }

  /** Enable `Effect.withSpan` tracing for this route. */
  trace(enabled = true): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      trace: enabled,
    })
  }

  /** Attach middleware (plain BunnyTS middleware, `effectMiddleware`, or `effectProvide`). */
  use<RReq extends R | BunnyRequestServices, RProvides = never, EMw = never>(
    mw: EffectMiddleware<AppContext, unknown, RReq, RProvides, EMw>,
  ): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R | RProvides, Fails>
  use(mw: Middleware): EffectRouteBuilder<M, Params, Query, Body, HeadersT, R, Fails>
  use(
    mw: Middleware | EffectMiddleware,
  ): EffectRouteBuilder<M, Params, Query, Body, HeadersT, any, Fails> {
    return new EffectRouteBuilder(this.#method, this.#path, {
      ...this.#state,
      middleware: [...this.#state.middleware, mw],
    })
  }

  /** Close the builder with a `function*`, Effect-returning function, direct Effect, or plain handler. */
  handle<A extends HandlerReturn>(
    effect: Effect.Effect<A, unknown, R | BunnyRequestServices>,
  ): TypedRoute<M, Params, Query, Body, HeadersT, A | Fails>
  handle<Ret extends EffectHandlerReturn<R>>(
    fn: (ctx: HandlerCtx<Params, Query, Body, HeadersT>) => Ret,
  ): TypedRoute<M, Params, Query, Body, HeadersT, HandlerSuccess<Ret> | Fails>
  handle(
    fnOrEffect:
      | ((ctx: HandlerCtx<Params, Query, Body, HeadersT>) => EffectHandlerReturn<R>)
      | Effect.Effect<HandlerReturn, unknown, R | BunnyRequestServices>,
  ): TypedRoute<M, Params, Query, Body, HeadersT, unknown> {
    const fn = normalizeEffectFn<[InternalHandlerCtx], unknown>(
      fnOrEffect as
        ((ctx: InternalHandlerCtx) => unknown) | Effect.Effect<HandlerReturn, unknown, unknown>,
    )

    const s = this.#state
    const hasBody =
      this.#method === "POST" ||
      this.#method === "PUT" ||
      this.#method === "PATCH" ||
      this.#method === "DELETE"
    let rb: RouteBuilder = new RouteBuilder(
      this.#method,
      this.#path,
      undefined,
      hasBody ? { body: BODY_RUNTIME } : undefined,
    )
    if (s.params !== undefined) rb = rb.params(s.params)
    if (s.query !== undefined) rb = rb.query(s.query)
    if (s.body !== undefined) rb = rb.body(s.body)
    if (s.headers !== undefined) rb = rb.headers(s.headers)
    if (Object.keys(s.meta).length > 0) rb = rb.meta(s.meta)
    if (s.throws !== undefined) rb = rb.throws(s.throws)
    if (s.errors !== undefined) rb = rb.errors(s.errors)

    const hasOwnLayer = s.layer !== undefined
    const ownHolder = hasOwnLayer ? new EffectRuntimeHolder<R>({ layer: s.layer }) : undefined
    const hasErrorOverrides =
      Object.keys(s.errorMap).length > 0 ||
      s.onError !== undefined ||
      s.onDefect !== undefined ||
      s.trace !== undefined

    const scopedOverrides: Partial<RunEffectOptions> | undefined = hasErrorOverrides
      ? {
          ...(Object.keys(s.errorMap).length > 0 && { errors: s.errorMap as EffectErrorMap }),
          ...(s.onError !== undefined && { onError: s.onError }),
          ...(s.onDefect !== undefined && { onDefect: s.onDefect }),
          ...(s.trace !== undefined && { trace: s.trace }),
        }
      : undefined

    const fallbackRunOpts: RunEffectOptions = {
      ...(scopedOverrides ?? {}),
      routePath: this.#path,
    }

    const wrapRouteEffect = (
      targetFn: (ictx: InternalHandlerCtx) => unknown,
      path: string,
      inheritedMeta?: Pick<EffectRouteMeta, "scopedOpts" | "ownHolder">,
    ): RouteHandler => {
      const effectiveScopedOpts = inheritedMeta?.scopedOpts ?? scopedOverrides
      const effectiveOwnHolder = inheritedMeta?.ownHolder ?? ownHolder
      const localFallback: RunEffectOptions =
        path === this.#path ? fallbackRunOpts : { ...(effectiveScopedOpts ?? {}), routePath: path }

      const wrapped: RouteHandler = (
        ictx: InternalHandlerCtx,
      ): HandlerReturn | Promise<HandlerReturn> => {
        const out = targetFn(ictx)
        if (Effect.isEffect(out)) {
          const activeEnv = getActiveEffectEnv(ictx)
          const activeFiberCtx = getActiveFiberContext(ictx)
          const opts =
            activeEnv !== undefined
              ? mergeRunOpts(activeEnv.opts, effectiveScopedOpts)
              : localFallback
          const eff = out as Effect.Effect<HandlerReturn, unknown, unknown>

          if (effectiveOwnHolder !== undefined) {
            const runOpts =
              activeFiberCtx !== undefined && effectiveScopedOpts?.trace !== true
                ? { ...opts, trace: false }
                : opts
            return runEffectWithMergedHolder(
              eff,
              effectiveOwnHolder,
              activeFiberCtx,
              activeEnv?.holder,
              ictx,
              runOpts,
            )
          }

          if (activeFiberCtx !== undefined) {
            return runEffectWithContext(eff, activeFiberCtx, ictx, {
              ...opts,
              trace: effectiveScopedOpts?.trace === true,
            })
          }
          return runEffectFast(eff, activeEnv?.holder ?? getEmptyRuntimeHolder(), ictx, opts)
        }
        return out as HandlerReturn | Promise<HandlerReturn>
      }

      setEffectRouteMeta(wrapped, {
        rawHandler: targetFn,
        ...(effectiveScopedOpts !== undefined && { scopedOpts: effectiveScopedOpts }),
        ...(effectiveOwnHolder !== undefined && { ownHolder: effectiveOwnHolder }),
      })
      return wrapped
    }

    const baseRoute = rb.handle(
      wrapRouteEffect(fn, this.#path) as unknown as (
        ctx: HandlerCtx,
      ) => HandlerReturn | Promise<HandlerReturn>,
    )

    const finalRoute =
      s.middleware.length > 0
        ? applyMixedMiddleware(baseRoute, s.middleware, this.#path, wrapRouteEffect, this.#path)
        : baseRoute

    return finalRoute as unknown as TypedRoute<M, Params, Query, Body, HeadersT, unknown>
  }
}

/** Effect-native `route` factory mirroring `@bunnyts/core`'s `route`. */
export const effectRoute: {
  readonly get: <P extends string>(path: P) => EffectRouteBuilder<"GET", PathParams<P>>
  readonly post: <P extends string>(path: P) => EffectRouteBuilder<"POST", PathParams<P>>
  readonly put: <P extends string>(path: P) => EffectRouteBuilder<"PUT", PathParams<P>>
  readonly patch: <P extends string>(path: P) => EffectRouteBuilder<"PATCH", PathParams<P>>
  readonly delete: <P extends string>(path: P) => EffectRouteBuilder<"DELETE", PathParams<P>>
  readonly head: <P extends string>(path: P) => EffectRouteBuilder<"HEAD", PathParams<P>>
  readonly options: <P extends string>(path: P) => EffectRouteBuilder<"OPTIONS", PathParams<P>>
  readonly lazy: <R extends Route>(loader: () => Promise<{ default: R } | R>) => Promise<R>
} = {
  get: <P extends string>(path: P) => new EffectRouteBuilder<"GET", PathParams<P>>("GET", path),
  post: <P extends string>(path: P) => new EffectRouteBuilder<"POST", PathParams<P>>("POST", path),
  put: <P extends string>(path: P) => new EffectRouteBuilder<"PUT", PathParams<P>>("PUT", path),
  patch: <P extends string>(path: P) =>
    new EffectRouteBuilder<"PATCH", PathParams<P>>("PATCH", path),
  delete: <P extends string>(path: P) =>
    new EffectRouteBuilder<"DELETE", PathParams<P>>("DELETE", path),
  head: <P extends string>(path: P) => new EffectRouteBuilder<"HEAD", PathParams<P>>("HEAD", path),
  options: <P extends string>(path: P) =>
    new EffectRouteBuilder<"OPTIONS", PathParams<P>>("OPTIONS", path),
  lazy: async <R extends Route>(loader: () => Promise<{ default: R } | R>): Promise<R> => {
    const mod = await loader()
    if (mod && typeof mod === "object" && "default" in mod) {
      return (mod as { default: R }).default
    }
    return mod as R
  },
}
