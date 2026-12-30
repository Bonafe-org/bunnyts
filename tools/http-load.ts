/** Raw TCP keep-alive HTTP/1.1 load generator, shared by the benchmark suite and the lab. */

export interface LoadResult {
  readonly rps: number
  readonly p50Us: number
  readonly p95Us: number
  readonly p99Us: number
  readonly count: number
  /** Answers with a status of 500 or more. */
  readonly serverErrors: number
  /** Connections that failed or closed before the end of the run. */
  readonly brokenConnections: number
}

// ASCII byte signature for "content-length:" (lowercased)
const CL_BYTES = new TextEncoder().encode("content-length:")

/**
 * Find the end byte index of one complete HTTP/1.1 response starting at
 * `start` within `data[0..end]`, or -1 if incomplete.
 * Zero TextDecoder, zero regex, zero string allocation.
 */
function findResponseEnd(data: Uint8Array, start: number, end: number): number {
  // 1. Scan for \r\n\r\n
  let headerEnd = -1
  for (let i = start; i + 3 < end; i++) {
    if (data[i] === 13 && data[i + 1] === 10 && data[i + 2] === 13 && data[i + 3] === 10) {
      headerEnd = i
      break
    }
  }
  if (headerEnd === -1) return -1

  // 2. Scan header bytes for "content-length:" (case-insensitive)
  let contentLen = -1
  const clLen = CL_BYTES.length
  for (let i = start; i + clLen < headerEnd; i++) {
    if (i > start && data[i - 1] !== 10) continue // must be at start of header line
    let match = true
    for (let k = 0; k < clLen; k++) {
      if ((data[i + k]! | 32) !== CL_BYTES[k]!) {
        match = false
        break
      }
    }
    if (match) {
      let p = i + clLen
      while (p < headerEnd && (data[p] === 32 || data[p] === 9)) p++
      let n = 0
      while (p < headerEnd) {
        const c = data[p]!
        if (c >= 48 && c <= 57) {
          n = n * 10 + (c - 48)
          p++
        } else {
          break
        }
      }
      contentLen = n
      break
    }
  }

  const bodyStart = headerEnd + 4
  if (contentLen >= 0) {
    const msgEnd = bodyStart + contentLen
    return msgEnd <= end ? msgEnd : -1
  }

  // Fallback for Transfer-Encoding: chunked (scan for terminating "0\r\n\r\n")
  for (let i = bodyStart; i + 4 < end; i++) {
    if (
      data[i] === 48 &&
      data[i + 1] === 13 &&
      data[i + 2] === 10 &&
      data[i + 3] === 13 &&
      data[i + 4] === 10
    ) {
      return i + 5
    }
  }
  return -1
}

/**
 * Fast zero-allocation HTTP/1.1 keep-alive load generator over `Bun.connect`.
 * Uses a hard deadline timer so stalled sockets can never hang the suite.
 *
 * The connections open before the clock starts. With several requests, each one repeats the
 * list, starting at a different place.
 */
export async function runHttpLoad(
  port: number,
  rawRequest: string | readonly string[],
  durationMs: number,
  concurrency: number,
  pipeline: number,
): Promise<LoadResult> {
  const requests = typeof rawRequest === "string" ? [rawRequest] : rawRequest
  if (requests.length === 0) throw new RangeError("the load needs at least one request")
  const batches = requests.map((request) => new TextEncoder().encode(request.repeat(pipeline)))

  const latencies: number[] = []
  let totalCompleted = 0
  let serverErrors = 0
  let brokenConnections = 0
  let running = true
  let deadline = Number.POSITIVE_INFINITY

  /** Opens one connection. The function it returns sends requests until the deadline. */
  const connect = async (index: number): Promise<() => void> => {
    let leftover: Uint8Array | null = null
    let unsent: Uint8Array | null = null
    let turn = index
    let inFlight = 0
    let batchStart = 0
    let closed = false
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      if (running) brokenConnections++
      // A normal close would keep the client's port busy for minutes, and a long experiment
      // would run out of them.
      sock.terminate()
      finished()
    }

    const write = (bytes: Uint8Array) => {
      const sent = Math.max(0, sock.write(bytes))
      unsent = sent < bytes.length ? bytes.subarray(sent) : null
    }

    const sendBatch = () => {
      if (performance.now() >= deadline) running = false
      if (!running || closed) {
        finish()
        return
      }
      batchStart = performance.now()
      inFlight = pipeline
      write(batches[turn++ % batches.length] as Uint8Array)
    }

    const onData = (chunk: Uint8Array) => {
      let data: Uint8Array
      if (leftover === null) {
        data = chunk
      } else {
        data = new Uint8Array(leftover.length + chunk.length)
        data.set(leftover, 0)
        data.set(chunk, leftover.length)
        leftover = null
      }

      let offset = 0
      const len = data.length
      while (offset < len) {
        const msgEnd = findResponseEnd(data, offset, len)
        if (msgEnd === -1) break
        // "HTTP/1.1 500": the first digit of the status is the tenth byte.
        if ((data[offset + 9] as number) >= 53) serverErrors++
        offset = msgEnd
        inFlight--
        totalCompleted++
      }

      if (offset < len) {
        leftover = data.slice(offset)
      }

      if (inFlight <= 0) {
        const perReqUs = ((performance.now() - batchStart) * 1000) / pipeline
        if (latencies.length < 40_000) latencies.push(perReqUs)
        sendBatch()
      }
    }

    const onClose = () => {
      closed = true
      if (batchStart > 0) finish()
    }
    const sock = await Bun.connect({
      hostname: "127.0.0.1",
      port,
      socket: {
        data: (_s, chunk) => onData(chunk),
        drain: () => {
          if (unsent) write(unsent)
        },
        close: onClose,
        error: onClose,
      },
    })
    stops.push(finish)
    return sendBatch
  }

  let open = concurrency
  const { promise: allFinished, resolve } = Promise.withResolvers<void>()
  const finished = () => {
    if (--open === 0) resolve()
  }
  const stops: (() => void)[] = []
  const starts: (() => void)[] = []
  // Windows refuses more than 200 connections that the server has not accepted yet.
  for (let first = 0; first < concurrency; first += 100) {
    const group = Math.min(100, concurrency - first)
    starts.push(...(await Promise.all(Array.from({ length: group }, (_, i) => connect(first + i)))))
  }

  const startWall = performance.now()
  deadline = startWall + durationMs
  const hardStop = setTimeout(() => {
    running = false
    for (const stop of stops) stop()
  }, durationMs + 500)
  for (const start of starts) start()
  await allFinished
  clearTimeout(hardStop)

  const elapsedSec = (performance.now() - startWall) / 1000
  latencies.sort((a, b) => a - b)
  const pct = (p: number) =>
    latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))] ?? 0
  return {
    rps: Math.round(totalCompleted / elapsedSec),
    p50Us: Math.round(pct(0.5) * 10) / 10,
    p95Us: Math.round(pct(0.95) * 10) / 10,
    p99Us: Math.round(pct(0.99) * 10) / 10,
    count: totalCompleted,
    serverErrors,
    brokenConnections,
  }
}
