/**
 * `app()` — builds an immutable, secure-by-default `BunnyApp` HTTP runtime
 * with both `fetch()` and native `Bun.serve({ routes })` compilation.
 */

import { trackServer } from "../http/client-ip.ts"
import { extractPathname, isHttpsUrl } from "../http/url.ts"
import { isThenable } from "../schema/standard.ts"
import { DEFAULT_SECURITY, type SecurityDefaults } from "../security/defaults.ts"
import type {
  AppConfig,
  HttpMethod,
  BunnyApp,
  PlainRouterConfig,
  Route,
  WebSocketRuntime,
} from "../types.ts"
import { buildBunRoutes } from "./bun-routes.ts"
import { RequestContext, hasContextOverrides } from "./context.ts"
import {
  type PreparedRoute,
  type RuntimeConfig,
  bootUnavailableResponse,
  createRuntimeConfig,
  dispatchFullAsync,
  finalize,
  runHandler,
  handleErrorSync,
  noRouteResponse,
  prepareRoute,
  rejectOverrideIfNeeded,
} from "./dispatch.ts"
import {
  type BootedState,
  type BunnyPlugin,
  WARM_EMPTY_BOOT,
  applyOnResponse,
  bootPlugins,
  compileHooks,
  disposePlugins,
  isBootlessPlugin,
  noopAsync,
} from "./plugins.ts"
import { EMPTY_PARAMS, Router, lastRouterMissSawOtherMethod } from "./router.ts"

export type RetryStatus = "idle" | "attempting" | number

export interface StartupController {
  readonly isReady: () => boolean
  readonly boot: () => BootedState | Promise<BootedState>
  readonly setRetry: (status: RetryStatus) => void
  readonly onDispose: (cleanup: () => void) => void
}

let startupControllers: WeakMap<BunnyApp, StartupController> | null = null

export function getStartupController(target: BunnyApp): StartupController | undefined {
  return startupControllers?.get(target)
}

/**
 * Build an immutable `BunnyApp` from routes, groups, routers, and plugins.
 *
 * @example
 * ```ts
 * const api = app({ routes: [route.get("/health").handle(() => ({ ok: true }))] })
 * ```
 */
/** How long `dispose()` waits for `defer()` tasks that are still running. */
const DEFERRED_DRAIN_LIMIT_MS = 10_000

export function app(config: AppConfig = {}): BunnyApp {
  const security: SecurityDefaults =
    config.security === undefined
      ? DEFAULT_SECURITY
      : { ...DEFAULT_SECURITY, ...config.security, serverHeader: false }

  const allRoutes: Route[] = config.routes ? [...config.routes] : []
  if (config.groups) {
    for (const g of config.groups) {
      allRoutes.push(...("toRouteGroup" in g ? g.toRouteGroup().routes : g.routes))
    }
  }
  if (config.router) collectPlainRouter(config.router, allRoutes)

  const plugins: readonly BunnyPlugin[] = config.plugins ?? []
  let needsBoot = false
  let hasDispose = false
  for (const p of plugins) {
    if (p.transformRoute) {
      for (let j = 0; j < allRoutes.length; j++) allRoutes[j] = p.transformRoute(allRoutes[j]!)
    }
    if (p.loadEnv || p.context || p.build) needsBoot = true
    if (p.dispose || p.context) hasDispose = true
  }

  let wsRuntime: WebSocketRuntime | undefined
  const preparedRoutes = allRoutes.map((r) => {
    wsRuntime ??= r.capabilities?.ws
    return prepareRoute(r, security)
  })

  let routerCache: Router<PreparedRoute> | null = null
  const getRouter = (): Router<PreparedRoute> => {
    if (routerCache === null) {
      const r = new Router<PreparedRoute>()
      for (const pr of preparedRoutes) r.add(pr)
      routerCache = r
    }
    return routerCache
  }

  const hooks = compileHooks(plugins)
  // Batches of `defer()` tasks that are still running, for `dispose()` to wait on.
  let runningDeferred: Set<Promise<void>> | null = null
  const trackDeferred = (running: Promise<void>): void => {
    const set = (runningDeferred ??= new Set())
    set.add(running)
    running.finally(() => set.delete(running))
  }
  const drainDeferred = async (): Promise<void> => {
    if (runningDeferred === null || runningDeferred.size === 0) return
    const set = runningDeferred
    let timer: ReturnType<typeof setTimeout> | undefined
    const settled = (async () => {
      while (set.size > 0) await Promise.allSettled([...set])
    })()
    const limit = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, DEFERRED_DRAIN_LIMIT_MS)
    })
    await Promise.race([settled, limit])
    clearTimeout(timer)
  }

  const rt = createRuntimeConfig(security, hooks, config.formatError, trackDeferred)
  const websocket = wsRuntime?.createHandler(config.websocket, security.bodyLimitBytes)

  let bootedPromise: Promise<BootedState> | null = null
  let bootedCache: BootedState | null = needsBoot ? null : WARM_EMPTY_BOOT
  let retryStatus: RetryStatus = "idle"
  let onDisposeHook: (() => void) | undefined
  let lastLogged: unknown
  /** Set by the first `dispose()`: later calls wait for it, and nothing boots after it. */
  let disposing: Promise<void> | null = null

  const commitBoot = (state: BootedState): BootedState => {
    bootedCache = state
    retryStatus = "idle"
    bootedPromise = null
    return state
  }

  const startBoot = (): BootedState | Promise<BootedState> => {
    if (bootedCache !== null) return bootedCache
    if (bootedPromise !== null) return bootedPromise
    if (disposing !== null) throw new Error("bunny: the app has already been disposed.")
    const res = bootPlugins(plugins, instance)
    if (isThenable<BootedState>(res)) {
      return (bootedPromise = res.then(commitBoot, (err) => {
        bootedPromise = null
        throw err
      }))
    }
    return commitBoot(res)
  }

  const ready = (): Promise<void> => {
    try {
      const res = startBoot()
      return isThenable<BootedState>(res) ? res.then(noopAsync) : Promise.resolve()
    } catch (err) {
      return Promise.reject(err)
    }
  }

  const unavailable = (req: Request, https: boolean): Response =>
    bootUnavailableResponse(https, rt, req, typeof retryStatus === "number" ? retryStatus : 0)

  const bootForRequest = (
    req: Request,
    https: boolean,
    onReady: (booted: BootedState) => Response | Promise<Response>,
  ): Response | Promise<Response> => {
    if (bootedPromise === null && typeof retryStatus === "number" && retryStatus > Date.now()) {
      return unavailable(req, https)
    }
    const onFail = (err: unknown): Response => {
      if (retryStatus === "idle" && err !== lastLogged) {
        lastLogged = err
        console.error("bunny: startup failed", err)
      }
      return unavailable(req, https)
    }
    try {
      const res = startBoot()
      return isThenable<BootedState>(res) ? res.then(onReady, onFail) : onReady(res)
    } catch (err) {
      return onFail(err)
    }
  }

  const hasFastDispatch = !hooks.hasLifecycle && hooks.derive.length === 0
  const hasPreRoute = hooks.preRoute.length > 0
  const hasOnNotFound = hooks.onNotFound.length > 0
  const fastPostEligible = hasFastDispatch && rt.formatError === undefined

  const dispatchCore = (
    cr: PreparedRoute,
    params: Record<string, string>,
    req: Request,
    https: boolean,
    booted: BootedState,
  ): Response | Promise<Response> => {
    if (hasFastDispatch && !hasContextOverrides()) {
      if (!cr.hasInput) {
        try {
          const ictx = new RequestContext(req, params, booted.staticCtx)
          return runHandler(ictx, https, rt, cr, req)
        } catch (e) {
          return handleErrorSync(e, https, rt, false, req, cr.headers)
        }
      }
      if (
        fastPostEligible &&
        cr.body !== null &&
        !cr.rawBody &&
        !cr.route.params &&
        !cr.route.query &&
        !cr.route.headers
      ) {
        const fast = cr.body.fastJsonPost(cr, params, req, https, rt, booted.staticCtx)
        if (fast !== null) return fast
      }
    }
    return dispatchFullAsync(rt, cr, params, req, https, booted)
  }

  const dispatch = (
    cr: PreparedRoute,
    params: Record<string, string>,
    req: Request,
    https: boolean,
    booted: BootedState,
  ): Response | Promise<Response> =>
    booted.wrapScope !== undefined
      ? booted.wrapScope(() => dispatchCore(cr, params, req, https, booted))
      : dispatchCore(cr, params, req, https, booted)

  const matchAndDispatch = (
    req: Request,
    rawUrl: string,
    qIdx: number,
    https: boolean,
    booted: BootedState,
  ): Response | Promise<Response> => {
    const pathname = extractPathname(rawUrl, qIdx)
    const method = req.method
    const router = getRouter()
    const staticHit = router.matchStatic(method, pathname)
    if (staticHit !== undefined && staticHit !== null) {
      return dispatch(staticHit, EMPTY_PARAMS, req, https, booted)
    }
    const match = router.findDynamic(method as HttpMethod, pathname)
    if (match !== null) return dispatch(match.route, match.params, req, https, booted)
    const allow =
      staticHit === null || lastRouterMissSawOtherMethod() ? router.allow(pathname) : null
    if (!hasOnNotFound) return noRouteResponse(method, pathname, allow, https, rt, req)
    return runShortCircuit(hooks.onNotFound, req, https, rt, () =>
      noRouteResponse(method, pathname, allow, https, rt, req),
    )
  }

  const routeRequest = (
    req: Request,
    rawUrl: string,
    https: boolean,
    booted: BootedState,
  ): Response | Promise<Response> => {
    const qIdx = rawUrl.indexOf("?")
    if (rt.rejectMethodOverride) {
      const rej = rejectOverrideIfNeeded(req, rawUrl, qIdx, https, rt)
      if (rej !== null) return rej
    }
    if (!hasPreRoute) return matchAndDispatch(req, rawUrl, qIdx, https, booted)
    return runShortCircuit(hooks.preRoute, req, https, rt, () =>
      matchAndDispatch(req, rawUrl, qIdx, https, booted),
    )
  }

  const handleFetch = (req: Request, server?: unknown): Response | Promise<Response> => {
    if (server !== undefined) {
      trackServer(server)
      wsRuntime?.bindServer(req, server)
    }
    const rawUrl = req.url
    const https = isHttpsUrl(rawUrl)
    return bootedCache === null
      ? bootForRequest(req, https, (b) => routeRequest(req, rawUrl, https, b))
      : routeRequest(req, rawUrl, https, bootedCache)
  }

  const fetch =
    hooks.onResponse.length > 0
      ? (req: Request, server?: unknown) => applyOnResponse(hooks, req, handleFetch(req, server))
      : handleFetch

  const routes = buildBunRoutes(preparedRoutes, rt, () => bootedCache, bootForRequest, dispatch)

  const teardown = async (): Promise<void> => {
    onDisposeHook?.()
    retryStatus = "idle"
    // Before the plugins go: a deferred task may still use what they own.
    await drainDeferred()
    if (!hasDispose && !needsBoot) return
    const booted = (await bootedPromise?.catch(() => null)) ?? bootedCache
    if (booted !== null) {
      await disposePlugins(plugins)
      await booted.disposeContext?.()
    } else if (hasDispose) {
      // Never booted, or the boot failed and rolled back what it had started.
      await disposePlugins(plugins.filter(isBootlessPlugin))
    }
  }
  const dispose = (): Promise<void> => (disposing ??= teardown())

  const instance: BunnyApp = {
    fetch,
    routes,
    ...(websocket !== undefined && { websocket }),
    routeList: Object.freeze(allRoutes),
    config,
    ready,
    dispose,
    [Symbol.asyncDispose]: dispose,
  }
  if (needsBoot) {
    ;(startupControllers ??= new WeakMap()).set(instance, {
      isReady: () => bootedCache !== null,
      boot: startBoot,
      setRetry: (status) => {
        retryStatus = status
      },
      onDispose: (cleanup) => {
        onDisposeHook = cleanup
      },
    })
  }
  return instance
}

async function runShortCircuit(
  hooks: readonly ((args: {
    readonly req: Request
  }) => Response | undefined | Promise<Response | undefined>)[],
  req: Request,
  https: boolean,
  rt: RuntimeConfig,
  next: () => Response | Promise<Response>,
): Promise<Response> {
  try {
    for (const h of hooks) {
      const r = await h({ req })
      if (r instanceof Response) return finalize(r, https, rt)
    }
  } catch (e) {
    return handleErrorSync(e, https, rt, false, req)
  }
  return next()
}

function collectPlainRouter(
  router: PlainRouterConfig,
  out: Route[],
  parents: readonly string[] = [],
): void {
  for (const [key, v] of Object.entries(router)) {
    if (!v || typeof v !== "object") continue
    const r = v as Partial<Route>
    if (
      typeof r.handler === "function" &&
      typeof r.method === "string" &&
      typeof r.path === "string"
    ) {
      out.push({ ...(v as Route), clientPath: [...parents, key] })
    } else {
      collectPlainRouter(v as PlainRouterConfig, out, [...parents, key])
    }
  }
}
