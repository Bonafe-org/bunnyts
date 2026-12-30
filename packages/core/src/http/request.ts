/**
 * Lazy, size-capped, prototype-safe request body parsing and the `BODY_RUNTIME`
 * capability attached to body-bearing verbs (`post`/`put`/`patch`/`delete`).
 */

import { RequestContext } from "../runtime/context.ts"
import {
  type PreparedRoute,
  type RuntimeConfig,
  finishOutput,
  handleErrorSync,
  rejectOverrideIfNeeded,
} from "../runtime/dispatch.ts"
import type { BootedState } from "../runtime/plugins.ts"
import { EMPTY_PARAMS } from "../runtime/router.ts"
import {
  SchemaValidationError,
  type StandardSchemaV1Props,
  type StandardSchemaV1Result,
  isThenable,
} from "../schema/standard.ts"
import {
  CONSTRUCTOR_KEY,
  DEFAULT_BODY_LIMIT_BYTES,
  DEFAULT_MAX_JSON_DEPTH,
  PrototypePollutionError,
  assertJsonDepthText,
  assertNoProtoKeys,
  assertSafeJson,
  isForbiddenJsonKey,
} from "../security/defaults.ts"
import { BunnyError } from "../security/error.ts"
import type { AppContext, BodyRuntime, BunRouteHandler } from "../types.ts"
import { clientIp, currentIpServer, setClientIp, trackServer } from "./client-ip.ts"
import { isHttpsUrl } from "./url.ts"

type BunRequestWithParams = Request & { readonly params?: Record<string, string> }

let utf8Decoder: TextDecoder | null = null
const decodeUtf8 = (b: Uint8Array): string => (utf8Decoder ??= new TextDecoder()).decode(b)

function jsonSafeReviver(key: string, value: unknown): unknown {
  if (isForbiddenJsonKey(key)) throw new PrototypePollutionError(key, [])
  return value
}

/** The most fields one `FormData` or URL-encoded form body may carry, unless set otherwise. */
export const DEFAULT_MAX_FORM_FIELDS = 1_000

export interface ReadBodyOptions {
  readonly maxBytes?: number
  readonly rejectProtoKeys?: boolean
  readonly maxJsonDepth?: number
  /** Turn `multipart/form-data` into a plain object, as a schema expects. Default: a `FormData`. */
  readonly coerceFormData?: boolean
  /** The most fields a form body may carry. Default: `DEFAULT_MAX_FORM_FIELDS` (`1_000`). */
  readonly maxFormFields?: number
}

export interface FormDataToObjectOptions {
  /** Refuse `__proto__`, `constructor`, and `prototype` keys with `400`. Default: `true`. */
  readonly rejectProtoKeys?: boolean
  /** The most entries accepted before answering `400`. Default: `DEFAULT_MAX_FORM_FIELDS`. */
  readonly maxFields?: number
}

function assertFieldLimit(maxFields: number): void {
  if (!Number.isInteger(maxFields) || maxFields < 0) {
    throw new RangeError(`maxFields must be a non-negative integer (got ${maxFields}).`)
  }
}

function tooManyFormFields(maxFields: number): BunnyError {
  return new BunnyError({
    status: 400,
    code: "too_many_form_fields",
    message: `Form body exceeds the ${maxFields}-field limit.`,
    why: "BunnyTS caps form fields by default, so one request can't hold memory and CPU with them.",
    fix: "Send fewer fields per request.",
  })
}

/** The entries of a form as an object: counted, without prototype keys, repeated keys as arrays. */
function collectFormEntries<Value>(
  entries: { forEach(callback: (value: Value, key: string) => void): void },
  opts: FormDataToObjectOptions,
): Record<string, Value | Value[]> {
  const maxFields = opts.maxFields ?? DEFAULT_MAX_FORM_FIELDS
  assertFieldLimit(maxFields)
  const rejectProtoKeys = opts.rejectProtoKeys !== false
  const out: Record<string, Value | Value[]> = {}
  let count = 0
  entries.forEach((value, key) => {
    if (++count > maxFields) throw tooManyFormFields(maxFields)
    if (isForbiddenJsonKey(key)) {
      if (!rejectProtoKeys) return
      throw new BunnyError({
        status: 400,
        code: "prototype_pollution_rejected",
        message: `Forbidden key "${key}" in form body.`,
        why: "The form contained a prototype-chain key (__proto__, constructor, or prototype).",
        fix: "Remove forbidden keys from the form payload.",
      })
    }
    if (!Object.hasOwn(out, key)) {
      out[key] = value
      return
    }
    const previous = out[key]!
    if (Array.isArray(previous)) previous.push(value)
    else out[key] = [previous, value]
  })
  return out
}

/**
 * A `FormData` as a plain object a schema can validate. A key sent once maps to its value
 * (`string | File`), a repeated key to an array in the order sent. Prototype keys and more than
 * `maxFields` entries are refused with `400`.
 */
export function formDataToObject(
  form: FormData,
  opts: FormDataToObjectOptions = {},
): Record<string, FormDataEntryValue | FormDataEntryValue[]> {
  return collectFormEntries(form, opts)
}

const formOptions = (opts: ReadBodyOptions): FormDataToObjectOptions => ({
  ...(opts.rejectProtoKeys !== undefined && { rejectProtoKeys: opts.rejectProtoKeys }),
  ...(opts.maxFormFields !== undefined && { maxFields: opts.maxFormFields }),
})

/** Read a request body as raw bytes, enforcing `maxBytes` across streamed chunks. */
export async function readBytesBody(
  req: Request,
  opts: ReadBodyOptions = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const max = opts.maxBytes ?? DEFAULT_BODY_LIMIT_BYTES
  if (!req.body) return new Uint8Array(0)
  const cl = req.headers.get("content-length")?.trim()
  if (cl && /^\d+$/.test(cl)) {
    const declared = Number(cl)
    if (declared > max) throw payloadTooLarge(declared, max)
  }

  let first: Uint8Array | null = null
  let chunks: Uint8Array[] | null = null
  let total = 0
  const reader = req.body.getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > max) {
        // Stop the source too, so nothing keeps producing a body nobody will read.
        const tooLarge = payloadTooLarge(total, max)
        cancelWithoutWaiting(reader, tooLarge)
        throw tooLarge
      }
      if (first === null) {
        first = value
      } else if (chunks === null) {
        chunks = [first, value]
      } else {
        chunks.push(value)
      }
    }
  } finally {
    try {
      reader.releaseLock?.()
    } catch {
      // A lock that cannot be released must not replace the error already on its way out.
    }
  }
  if (first === null) return new Uint8Array(0)
  if (chunks === null) return first as Uint8Array<ArrayBuffer>
  const out = new Uint8Array(total)
  let offset = 0
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i]!, offset)
    offset += chunks[i]!.byteLength
  }
  return out
}

/** Read a request body as UTF-8 text, enforcing `maxBytes`. */
export async function readTextBody(req: Request, opts: ReadBodyOptions = {}): Promise<string> {
  const max = opts.maxBytes ?? DEFAULT_BODY_LIMIT_BYTES
  if (!req.body) return ""

  // Always counted chunk by chunk: `req.text()` would buffer the whole stream before the
  // limit is checked, however small the declared `Content-Length`.
  const bytes = await readBytesBody(req, opts)
  return bytes.byteLength === 0 ? "" : decodeUtf8(bytes)
}

/** Parse a JSON request body with size, depth, and prototype-pollution guards. */
export async function parseJsonBody(req: Request, opts: ReadBodyOptions = {}): Promise<unknown> {
  const text = await readTextBody(req, opts)
  if (text === "") return undefined

  const maxDepth = opts.maxJsonDepth ?? DEFAULT_MAX_JSON_DEPTH
  if (maxDepth > 0 && text.length > maxDepth * 2) assertJsonDepthText(text, maxDepth)

  const needsGuard =
    opts.rejectProtoKeys !== false &&
    (text.includes("__proto__") ||
      text.includes(CONSTRUCTOR_KEY) ||
      text.includes("prototype") ||
      text.includes("\\u"))

  let parsed: unknown
  try {
    parsed = needsGuard ? JSON.parse(text, jsonSafeReviver) : JSON.parse(text)
  } catch (e) {
    if (e instanceof PrototypePollutionError) throw e
    throw invalidJsonError(e)
  }
  if (needsGuard) assertNoProtoKeys(parsed)
  return parsed
}

/** True for `application/json` and structured suffixes like `application/vnd.api+json`. */
export function isJsonType(contentType: string): boolean {
  if (contentType === "application/json" || contentType.startsWith("application/json;")) return true
  const semi = contentType.indexOf(";")
  const type = (semi < 0 ? contentType : contentType.slice(0, semi)).trim().toLowerCase()
  return type === "application/json" || type.endsWith("+json")
}

/** Parse a request body according to its `Content-Type` header. */
export async function parseBodyAuto(req: Request, opts: ReadBodyOptions = {}): Promise<unknown> {
  const rawCt = req.headers.get("content-type")
  if (!rawCt || isJsonType(rawCt)) return parseJsonBody(req, opts)
  const ct = rawCt.trim().toLowerCase()
  const semi = ct.indexOf(";")
  // The media type alone, so `multipart/form-data-x` is not taken for a form.
  const media = (semi < 0 ? ct : ct.slice(0, semi)).trim()
  if (media.startsWith("text/")) return readTextBody(req, opts)
  if (media === "application/x-www-form-urlencoded") {
    return collectFormEntries(new URLSearchParams(await readTextBody(req, opts)), formOptions(opts))
  }
  if (media === "multipart/form-data") {
    const maxFields = opts.maxFormFields ?? DEFAULT_MAX_FORM_FIELDS
    assertFieldLimit(maxFields)
    const bytes = await readBytesBody(req, opts)
    let form: FormData
    try {
      form = await new Response(bytes, { headers: { "content-type": rawCt } }).formData()
    } catch (e) {
      throw new BunnyError({
        status: 400,
        code: "invalid_form_data",
        message: "Request body is not valid multipart/form-data.",
        fix: "Send a multipart body whose boundary matches the Content-Type header.",
        cause: e,
      })
    }
    if (opts.coerceFormData) return collectFormEntries(form, formOptions(opts))
    let count = 0
    form.forEach(() => {
      if (++count > maxFields) throw tooManyFormFields(maxFields)
    })
    return form
  }
  return (await readBytesBody(req, opts)).buffer
}

/** Tell the source to stop. The `413` does not wait for a `cancel()` that hangs or throws. */
function cancelWithoutWaiting(
  source: ReadableStreamDefaultReader<Uint8Array> | ReadableStream<Uint8Array>,
  reason: unknown,
): void {
  try {
    source.cancel(reason).catch(() => {})
  } catch {
    // Nothing to do: the caller is already answering with `reason`.
  }
}

/**
 * Wrap a body stream so it errors with 413 as soon as cumulative bytes exceed `maxBytes`.
 * Nothing is pulled from `body` until the wrapped stream is read.
 */
export function limitBody(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): ReadableStream<Uint8Array> {
  let total = 0
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  let cancelled = false
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        reader ??= body.getReader()
        // One read asks for one chunk, so an empty chunk is skipped and not answered with.
        while (true) {
          const { done, value } = await reader.read()
          if (done) {
            controller.close()
            return
          }
          if (value === undefined || value.byteLength === 0) continue
          total += value.byteLength
          if (total > maxBytes) {
            const tooLarge = payloadTooLarge(total, maxBytes)
            cancelled = true
            cancelWithoutWaiting(reader, tooLarge)
            controller.error(tooLarge)
            return
          }
          controller.enqueue(value)
          return
        }
      },
      cancel(reason) {
        if (cancelled) return
        cancelled = true
        cancelWithoutWaiting(reader ?? body, reason)
      },
    },
    { highWaterMark: 0 },
  )
}

export function payloadTooLarge(got: number, max: number): BunnyError {
  return new BunnyError({
    status: 413,
    code: "body_too_large",
    message: `Request body exceeds the ${max}-byte limit (got ${got} bytes).`,
    why: "BunnyTS caps request bodies by default to prevent memory-exhaustion DoS.",
    fix: "Send a smaller payload, or raise `bodyLimitBytes` for this route or in `security`.",
  })
}

function protoToBunnyError(e: PrototypePollutionError): BunnyError {
  return new BunnyError({
    status: 400,
    code: "prototype_pollution_rejected",
    message: e.message,
    why: "Request JSON contained a forbidden prototype-chain key (__proto__, constructor, or prototype).",
    fix: "Remove forbidden keys from the JSON payload.",
  })
}

function invalidJsonError(err: unknown): BunnyError {
  return new BunnyError({
    status: 400,
    code: "invalid_json",
    message: "Request body is not valid JSON.",
    why: err instanceof Error ? err.message : String(err),
    fix: "Ensure the payload is well-formed JSON and the Content-Type header matches.",
    cause: err,
  })
}

async function parseBodyForRuntime(req: Request, opts: ReadBodyOptions): Promise<unknown> {
  try {
    return await parseBodyAuto(req, opts)
  } catch (e) {
    if (e instanceof PrototypePollutionError) throw protoToBunnyError(e)
    throw e
  }
}

function limitRawRequest(req: Request, maxBytes: number): Request {
  const declared = req.headers.get("content-length")
  if (declared !== null) {
    const length = parseStrictContentLength(declared)
    if (length > maxBytes) throw payloadTooLarge(length, maxBytes)
  }
  if (req.body === null) return req
  // The declared length is the client's word. The stream is counted as well, because a
  // `Request` passed to `app.fetch()` can carry more bytes than its header says.
  const limited = new Request(req, { body: limitBody(req.body, maxBytes) })
  const ip = clientIp(req)
  if (ip !== null) setClientIp(limited, ip)
  return limited
}

function parseStrictContentLength(raw: string): number {
  let start = 0
  let end = raw.length
  while (start < end && raw.charCodeAt(start) <= 32) start++
  while (end > start && raw.charCodeAt(end - 1) <= 32) end--
  if (start === end) return -1
  let n = 0
  for (let i = start; i < end; i++) {
    const d = raw.charCodeAt(i) - 48
    if (d < 0 || d > 9) return -1
    n = n * 10 + d
    if (!Number.isSafeInteger(n)) return -1
  }
  return n
}

function handleParsedJsonPost(
  parsed: unknown,
  bodyBytes: number,
  cr: PreparedRoute,
  params: Record<string, string>,
  req: Request,
  https: boolean,
  rt: RuntimeConfig,
  staticCtx: AppContext,
  bodyStandard: StandardSchemaV1Props<unknown, unknown> | null,
): Response | Promise<Response> {
  try {
    if (rt.maxJsonDepth > 0 && bodyBytes > rt.maxJsonDepth * 2) {
      assertSafeJson(parsed, rt.maxJsonDepth, rt.rejectProtoKeys)
    } else if (rt.rejectProtoKeys) {
      assertNoProtoKeys(parsed)
    }
    const fn = cr.handler
    if (bodyStandard !== null) {
      const r = bodyStandard.validate(parsed)
      const done = (res: StandardSchemaV1Result<unknown>): Response | Promise<Response> => {
        if (res.issues?.length) throw new SchemaValidationError(res.issues)
        const ictx = new RequestContext(req, params, staticCtx, (res as { value: unknown }).value)
        return finishOutput(fn(ictx), https, rt, cr, req, ictx)
      }
      // `catch` after `then`: a failed validation is thrown by `done`, which the second
      // argument of `then` would not see.
      return isThenable<StandardSchemaV1Result<unknown>>(r)
        ? Promise.resolve(r)
            .then(done)
            .catch((e: unknown) => handleErrorSync(e, https, rt, false, req, cr.headers))
        : done(r)
    }
    const ictx = new RequestContext(req, params, staticCtx, parsed)
    return finishOutput(fn(ictx), https, rt, cr, req, ictx)
  } catch (e) {
    return handleErrorSync(
      e instanceof PrototypePollutionError ? protoToBunnyError(e) : e,
      https,
      rt,
      false,
      req,
      cr.headers,
    )
  }
}

function fastJsonPost(
  cr: PreparedRoute,
  params: Record<string, string>,
  req: Request,
  https: boolean,
  rt: RuntimeConfig,
  staticCtx: AppContext,
): Response | Promise<Response> | null {
  const h = req.headers
  const ct = h.get("content-type")
  const clHeader = ct !== null && isJsonType(ct) ? h.get("content-length") : null
  if (clHeader === null) return null
  const cl = parseStrictContentLength(clHeader)
  if (cl <= 0) return null
  const limit = cr.bodyLimitBytes
  if (cl > limit)
    return handleErrorSync(payloadTooLarge(cl, limit), https, rt, false, req, cr.headers)
  const bodyStandard = cr.route.body ? cr.route.body["~standard"] : null

  // `app.fetch()` is not socket-framed: the stream can be longer than the declared length,
  // so it is counted while it is read and never buffered past the limit.
  return readBytesBody(req, { maxBytes: limit }).then(
    (bytes): Response | Promise<Response> => {
      const text = bytes.byteLength === 0 ? "" : decodeUtf8(bytes)
      if (rt.maxJsonDepth > 0 && text.length > rt.maxJsonDepth * 2) {
        try {
          assertJsonDepthText(text, rt.maxJsonDepth)
        } catch (e) {
          return handleErrorSync(e, https, rt, false, req, cr.headers)
        }
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch (e) {
        return handleErrorSync(invalidJsonError(e), https, rt, false, req, cr.headers)
      }
      return handleParsedJsonPost(
        parsed,
        text.length,
        cr,
        params,
        req,
        https,
        rt,
        staticCtx,
        bodyStandard,
      )
    },
    (err: unknown) =>
      handleErrorSync(
        err instanceof BunnyError ? err : invalidJsonError(err),
        https,
        rt,
        false,
        req,
        cr.headers,
      ),
  )
}

/** Single-Promise Bun native fast path for JSON POST/PUT/PATCH routes. */
function compileJsonPost(
  cr: PreparedRoute,
  rt: RuntimeConfig,
  staticCtx: AppContext,
  bodyStandard: StandardSchemaV1Props<unknown, unknown> | null,
  isParam: boolean,
  warmBooted: BootedState,
  dispatchWithScope: (
    cr: PreparedRoute,
    params: Record<string, string>,
    req: Request,
    https: boolean,
    booted: BootedState,
  ) => Response | Promise<Response>,
): BunRouteHandler {
  const limit = cr.bodyLimitBytes
  const badHttp = (err: unknown): Response =>
    handleErrorSync(invalidJsonError(err), false, rt, false, undefined, cr.headers)
  const badHttps = (err: unknown): Response =>
    handleErrorSync(invalidJsonError(err), true, rt, false, undefined, cr.headers)

  return (req: Request, server?: unknown): Response | Promise<Response> => {
    if (server !== currentIpServer && server !== undefined) trackServer(server)
    const h = req.headers
    let https = false
    if (rt.checkUrl) {
      const rawUrl = req.url
      https = rt.hstsEnv !== false && isHttpsUrl(rawUrl)
      if (rt.rejectMethodOverride) {
        const rej = rejectOverrideIfNeeded(req, rawUrl, rawUrl.indexOf("?"), https, rt, h)
        if (rej !== null) return rej
      }
    }
    const params = isParam ? ((req as BunRequestWithParams).params ?? EMPTY_PARAMS) : EMPTY_PARAMS
    const ct = h.get("content-type")
    const clHeader = ct !== null && isJsonType(ct) ? h.get("content-length") : null
    if (clHeader === null) return dispatchWithScope(cr, params, req, https, warmBooted)
    const cl = parseStrictContentLength(clHeader)
    if (cl <= 0) return dispatchWithScope(cr, params, req, https, warmBooted)
    if (cl > limit)
      return handleErrorSync(payloadTooLarge(cl, limit), https, rt, false, req, cr.headers)

    return req
      .json()
      .then(
        (parsed: unknown) =>
          handleParsedJsonPost(parsed, cl, cr, params, req, https, rt, staticCtx, bodyStandard),
        https ? badHttps : badHttp,
      )
  }
}

/** Body-parsing capability attached by body-bearing verbs so GET-only apps tree-shake `request.ts`. */
export const BODY_RUNTIME: BodyRuntime = {
  parseBody: parseBodyForRuntime,
  limitReq: limitRawRequest,
  fastJsonPost,
  compileJsonPost,
} satisfies BodyRuntime
