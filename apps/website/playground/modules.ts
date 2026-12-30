/**
 * The packages a playground project can import. Each one is checked to run without Bun-only
 * APIs; add a package here only after its handlers work in the worker.
 */
import * as auth from "@bunnyts/auth"
import * as core from "@bunnyts/core"
import * as cors from "@bunnyts/cors"
import * as etag from "@bunnyts/etag"
import * as openapi from "@bunnyts/openapi"
import * as openapiValibot from "@bunnyts/openapi-valibot"
import * as valibot from "valibot"
import type { ModuleRegistry } from "./run"

export const PLAYGROUND_MODULES: ModuleRegistry = {
  "@bunnyts/core": core,
  "@bunnyts/cors": cors,
  "@bunnyts/etag": etag,
  "@bunnyts/auth": auth,
  "@bunnyts/openapi": openapi,
  "@bunnyts/openapi-valibot": openapiValibot,
  valibot,
}
