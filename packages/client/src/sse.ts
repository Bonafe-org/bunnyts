/**
 * SSE subscribe helper.
 *
 *   for await (const event of subscribe("/events", { baseUrl })) { ... }
 *   for await (const event of subscribe("/chat/stream", { baseUrl, body })) { ... }
 */

export const DEFAULT_MAX_EVENT_BYTES = 1_048_576

export interface SubscribeOptions {
  readonly baseUrl?: string
  /** Sent with the request. Pass a function for values that change, such as a token. */
  readonly headers?:
    Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>)
  /** Default: `GET`, or `POST` when there is a `body`. */
  readonly method?: string
  /** Sent as JSON, for a stream that starts from a request body. */
  readonly body?: unknown
  readonly signal?: AbortSignal
  readonly fetch?: typeof fetch
  /** Maximum buffered size for an SSE event in bytes (default: 1 MiB). */
  readonly maxEventBytes?: number
}

export async function* subscribe(
  path: string,
  opts: SubscribeOptions = {},
): AsyncGenerator<{ type: string; data: string; id?: string }> {
  const maxEventBytes = opts.maxEventBytes ?? DEFAULT_MAX_EVENT_BYTES
  if (!Number.isFinite(maxEventBytes) || maxEventBytes <= 0) {
    throw new Error(`sse: maxEventBytes must be a positive finite number`)
  }
  const url = opts.baseUrl
    ? `${opts.baseUrl.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`
    : path
  const fetchImpl = opts.fetch ?? globalThis.fetch.bind(globalThis)
  const headers = typeof opts.headers === "function" ? await opts.headers() : opts.headers
  const hasBody = opts.body !== undefined
  const res = await fetchImpl(url, {
    method: opts.method ?? (hasBody ? "POST" : "GET"),
    headers: {
      accept: "text/event-stream",
      ...(hasBody && { "content-type": "application/json" }),
      ...headers,
    },
    ...(hasBody && { body: JSON.stringify(opts.body) }),
    ...(opts.signal ? { signal: opts.signal } : {}),
  })
  if (!res.ok) {
    await res.body?.cancel()
    throw Object.assign(new Error(`sse: HTTP ${res.status}`), { status: res.status })
  }
  if (!res.body) throw new Error("sse: empty response body")

  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  const reader = res.body.getReader()
  let buf = ""
  let bufBytes = 0
  // Lines may end in \r\n, and a chunk may end between the two.
  let heldReturn = ""
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      const text = heldReturn + decoder.decode(value, { stream: true })
      heldReturn = text.endsWith("\r") ? "\r" : ""
      const chunk = text.slice(0, text.length - heldReturn.length).replace(/\r\n?/g, "\n")
      buf += chunk
      bufBytes += encoder.encode(chunk).byteLength
      let idx = buf.indexOf("\n\n")
      let drained = false
      while (idx >= 0) {
        drained = true
        const raw = buf.slice(0, idx)
        if (encoder.encode(raw).byteLength > maxEventBytes) {
          throw new Error(`sse: event exceeded maxEventBytes (${maxEventBytes})`)
        }
        buf = buf.slice(idx + 2)
        // Events that arrived together are not handed over after the caller has left.
        opts.signal?.throwIfAborted()
        const event = parseSseEvent(raw)
        if (event !== null) yield event
        idx = buf.indexOf("\n\n")
      }
      if (drained) {
        bufBytes = buf.length === 0 ? 0 : encoder.encode(buf).byteLength
      }
      if (bufBytes > maxEventBytes) {
        throw new Error(`sse: event exceeded maxEventBytes (${maxEventBytes})`)
      }
    }
  } finally {
    // Otherwise the server keeps sending to a loop that has ended.
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

/** `null` for a block without data, such as a keep-alive comment. */
function parseSseEvent(raw: string): { type: string; data: string; id?: string } | null {
  let type = "message"
  const dataLines: string[] = []
  let id: string | undefined
  for (const line of raw.split("\n")) {
    if (!line || line.startsWith(":")) continue
    const colon = line.indexOf(":")
    const k = colon < 0 ? line : line.slice(0, colon)
    const v = colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "")
    if (k === "event") type = v
    else if (k === "data") dataLines.push(v)
    else if (k === "id") id = v
  }
  if (dataLines.length === 0) return null
  return { type, data: dataLines.join("\n"), ...(id !== undefined && { id }) }
}
