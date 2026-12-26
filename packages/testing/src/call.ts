/**
 * `call(app, method, path, init?)` — runs the full pipeline in-process,
 * returns a real Response. The recommended integration-test primitive.
 *
 * Accepts either a `BunnyApp` (from `app({...})`) or a `Bunny`
 * instance (from `new Bunny()` / `bunny()`). The latter is lowered via
 * `.build()` so tests never need to call it manually.
 */

import { type HttpMethod, Bunny, type BunnyApp } from "@bunnyts/core"
import { type FakeRequestInit, fakeRequest } from "./request.ts"

export function call(
  app: BunnyApp | Bunny,
  method: HttpMethod,
  path: string,
  init: FakeRequestInit = {},
): Promise<Response> {
  const built = app instanceof Bunny ? app.build() : app
  return Promise.resolve(built.fetch(fakeRequest(method, path, init)))
}
