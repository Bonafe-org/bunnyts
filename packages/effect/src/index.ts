/**
 * @bunnyts/effect — idiomatic, opt-in Effect v4 integration for BunnyTS.
 *
 * Zero overhead when not used. Supports direct `function*` route & middleware
 * handlers, bottom-up service (`R`) & error (`E`) inference, zero-generic
 * `effectProvide(Tag, fn)`, auto-typed `.catchTags()`, Effect Schema -> OpenAPI
 * 3.1/3.2 projection, fiber-interrupting SSE/streaming, and `.withLayer()` tests.
 */

// Plugin, Effect-native BunnyTS builder, and server lifecycle
export { EffectBunny } from "./bunny.ts"
export { effectPlugin, bunnyEffect } from "./plugin.ts"
export { BunnyServer, serveEffect, serverLayer } from "./server.ts"
export type {
  EffectAnyHandlerReturn,
  EffectPlugin,
  EffectPluginOptions,
  EffectRouteOpts,
  EffectSubApp,
  EffectVerbCtx,
  EffectVerbHandler,
  ExtractHandlerRequirements,
  ExtractMiddlewareError,
  ExtractMiddlewareProvides,
  ExtractMiddlewareRequirements,
  BunnyEffectOptions,
  RouteMiddlewareErrors,
  RouteMiddlewareRequirements,
  RouteProvidedServices,
  ServeEffectTarget,
  TypedEffectErrorMap,
} from "./types.ts"

// Per-route builders & handler wrapper
export { EffectRouteBuilder, effectHandler, effectRoute } from "./route.ts"
export type {
  EffectGeneratorReturn,
  EffectHandlerOptions,
  EffectHandlerReturn,
  ExtractHandlerError,
  HandlerSuccess,
  NonEffectHandlerReturn,
} from "./route.ts"

// Effect-native middleware & zero-generic context providers
export {
  EFFECT_MIDDLEWARE_BRAND,
  effectMiddleware,
  effectProvide,
  isEffectMiddleware,
  isGeneratorFunction,
} from "./middleware.ts"
export type {
  EffectMiddleware,
  EffectMiddlewareArgs,
  EffectMiddlewareFn,
  EffectProvideArgs,
} from "./middleware.ts"

// Request-scoped Effect services
export { BunnyContext, BunnyHandlerContext, BunnyRequest } from "./services.ts"
export type { BunnyRequestServices } from "./services.ts"

// Typed HTTP errors & Cause mapping
export {
  HTTP_ERROR_BRAND,
  HttpError,
  TaggedHttpError,
  causeToResponse,
  httpError,
} from "./errors.ts"
export type {
  EffectErrorMap,
  EffectErrorMapper,
  EffectErrorResult,
  ErrorMappingOptions,
  HttpErrorFields,
  TaggedHttpErrorClass,
  TaggedHttpErrorDefaults,
  TaggedHttpErrorInstance,
} from "./errors.ts"

// Typed errors → route contract (OpenAPI, client manifest)
export { routePolicy } from "./policy.ts"
export type { RetryPolicy, RetrySchedule, RoutePolicy } from "./policy.ts"
export { projectErrors } from "./error-contract.ts"
export type {
  DeclaresHttpError,
  FailureResponse,
  HttpErrorBody,
  HttpErrorContract,
  ProjectedErrors,
} from "./error-contract.ts"
// Effect Schema ↔ Standard Schema + OpenAPI converter
export { effectSchema, effectSchemaConverter, isEffectSchema, toStandardSchema } from "./schema.ts"
export type {
  EffectDecoderSchema,
  EffectOpenApiConverter,
  EffectOrStandardSchema,
  InferEffectOrStandard,
} from "./schema.ts"

// Effect Stream → HTTP streaming / SSE
export { effectSse, effectStream } from "./stream.ts"
export type { EffectSseEvent } from "./stream.ts"

// Low-level runtime utilities
export { EffectRuntimeHolder, runEffectFast, runEffectWithContext } from "./runtime.ts"
export type { RunEffectOptions } from "./runtime.ts"
