/**
 * E3 — worker protocol spike. See docs/experiments/E3-worker-protocol.md.
 * Usage: bun experiments/e3/run.ts [repetitions=5]
 */
import { join } from "node:path"
import { grpc } from "./grpc.ts"
import { EMPTY, type Frame, type Link, type Transport } from "./transport.ts"
import { ws } from "./ws.ts"

const REPS = Number(process.argv[2] ?? 5)
const out = (o: unknown): void => void process.stdout.write(`${JSON.stringify(o)}\n`)
const pct = (v: number[], p: number): number =>
  Number([...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))]!.toFixed(3))

async function startServer(
  t: Transport,
  port: number,
): Promise<{ kill(): Promise<void>; readyMs: number }> {
  const t0 = performance.now()
  const proc = Bun.spawn(["bun", join(import.meta.dir, "server.ts"), t.name, String(port)], {
    stdout: "pipe",
    stderr: "inherit",
  })
  const reader = proc.stdout.getReader()
  const { value } = await reader.read()
  if (!new TextDecoder().decode(value).includes("listening"))
    throw new Error("server did not start")
  return {
    readyMs: performance.now() - t0,
    kill: async () => {
      proc.kill("SIGKILL")
      await proc.exited
    },
  }
}

/** A client link plus a way to await the reply to a given seq. */
async function client(
  t: Transport,
  port: number,
): Promise<{ link: Link; ask(f: Frame): Promise<Frame> }> {
  const waiting = new Map<number, (f: Frame) => void>()
  const link = await t.connect(port, (f) => {
    waiting.get(f.seq)?.(f)
    waiting.delete(f.seq)
  })
  return {
    link,
    ask: (f) =>
      new Promise<Frame>((resolve) => {
        waiting.set(f.seq, resolve)
        void link.send(f)
      }),
  }
}

async function scenario(t: Transport, port: number, rep: number): Promise<void> {
  const server = await startServer(t, port)

  // A. First connection: process start to first acknowledged hello.
  const tConnect = performance.now()
  const c = await client(t, port)
  await c.ask({ kind: "hello", seq: 1, body: EMPTY })
  const connectMs = performance.now() - tConnect

  // B. Sequential round trips on one stream.
  const rtt: number[] = []
  for (let i = 0; i < 5000; i++) {
    const s = performance.now()
    await c.ask({ kind: "ping", seq: 10 + i, body: EMPTY })
    rtt.push(performance.now() - s)
  }

  // C. 100 workers, 200 round trips each, all at once.
  const many = await Promise.all(Array.from({ length: 100 }, () => client(t, port)))
  const concurrent: number[] = []
  const tMany = performance.now()
  await Promise.all(
    many.map(async (m) => {
      for (let i = 0; i < 200; i++) {
        const s = performance.now()
        await m.ask({ kind: "ping", seq: 1 + i, body: EMPTY })
        concurrent.push(performance.now() - s)
      }
    }),
  )
  const manyMs = performance.now() - tMany
  for (const m of many) m.link.close()

  // D. Log streaming, 200k frames of 256 bytes, against a fast and a slow server.
  const body = new Uint8Array(256).fill(120)
  const stream = async (
    slow: boolean,
  ): Promise<{ ms: number; serverPeakRssMb: number; got: number }> => {
    await c.link.send({ kind: "slow", seq: slow ? 1 : 0, body: EMPTY })
    const s = performance.now()
    for (let i = 0; i < 200_000; i++) await c.link.send({ kind: "log", seq: i, body })
    const report = await c.ask({ kind: "report", seq: 9_000_000 + (slow ? 1 : 0), body: EMPTY })
    const r = JSON.parse(new TextDecoder().decode(report.body)) as { logs: number; peakRss: number }
    return {
      ms: performance.now() - s,
      serverPeakRssMb: Math.round(r.peakRss / 1048576),
      got: r.logs,
    }
  }
  const fast = await stream(false)
  const slow = await stream(true)

  // E. Server dies. How long until the worker notices, and until it is reconnected?
  const tKill = performance.now()
  await server.kill()
  await c.link.closed
  const noticeMs = performance.now() - tKill
  await Bun.sleep(1000)
  const tRestart = performance.now()
  const second = await startServer(t, port)
  let again: Awaited<ReturnType<typeof client>> | undefined
  while (again === undefined) {
    try {
      again = await client(t, port)
      await again.ask({ kind: "hello", seq: 1, body: EMPTY })
    } catch {
      await Bun.sleep(100)
    }
  }
  const reconnectMs = performance.now() - tRestart
  again.link.close()
  await second.kill()

  out({
    experiment: "E3",
    transport: t.name,
    rep,
    serverReadyMs: Math.round(server.readyMs),
    firstConnectMs: Number(connectMs.toFixed(1)),
    rttP50Ms: pct(rtt, 0.5),
    rttP99Ms: pct(rtt, 0.99),
    concurrentP50Ms: pct(concurrent, 0.5),
    concurrentP99Ms: pct(concurrent, 0.99),
    concurrentRoundTripsPerS: Math.round(20_000 / (manyMs / 1000)),
    streamFastMs: Math.round(fast.ms),
    streamFastFramesPerS: Math.round(200_000 / (fast.ms / 1000)),
    streamFastServerPeakRssMb: fast.serverPeakRssMb,
    streamSlowMs: Math.round(slow.ms),
    streamSlowServerPeakRssMb: slow.serverPeakRssMb,
    framesDelivered: [fast.got, slow.got],
    noticeDeadServerMs: Math.round(noticeMs),
    restartToReconnectedMs: Math.round(reconnectMs),
    clientRssMb: Math.round(process.memoryUsage().rss / 1048576),
  })
}

// Alternate transports so drift on the machine affects both equally.
for (let rep = 1; rep <= REPS; rep++) {
  await scenario(ws, 7611, rep)
  await scenario(grpc, 7612, rep)
}
process.exit(0)
