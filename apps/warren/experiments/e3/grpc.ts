import { join } from "node:path"
import * as grpcJs from "@grpc/grpc-js"
import * as loader from "@grpc/proto-loader"
import type { Frame, Link, OnFrame, Transport } from "./transport.ts"

const def = loader.loadSync(join(import.meta.dir, "frame.proto"), { longs: Number })
const pkg = grpcJs.loadPackageDefinition(def) as any
const WorkerLink = pkg.warren.e3.WorkerLink

type Duplex = grpcJs.ServerDuplexStream<Frame, Frame> | grpcJs.ClientDuplexStream<Frame, Frame>

function linkOf(stream: Duplex, end: () => void): Link {
  let done!: () => void
  const closed = new Promise<void>((r) => (done = r))
  stream.on("end", done)
  stream.on("close", done)
  stream.on("error", done)
  return {
    async send(frame) {
      if (!stream.write(frame)) await new Promise<void>((r) => stream.once("drain", () => r()))
    },
    close: end,
    closed,
  }
}

/** Reads with `for await`, so a slow handler pauses the stream (HTTP/2 flow control). */
async function pump(stream: Duplex, link: Link, onFrame: OnFrame): Promise<void> {
  try {
    for await (const frame of stream as AsyncIterable<Frame>) await onFrame(frame, link)
  } catch {
    /* stream reset: the link's closed promise already resolved */
  }
}

export const grpc: Transport = {
  name: "grpc",

  async serve(port, onFrame) {
    const server = new grpcJs.Server({ "grpc.max_receive_message_length": 4 * 1024 * 1024 })
    server.addService(WorkerLink.service, {
      Connect(stream: grpcJs.ServerDuplexStream<Frame, Frame>) {
        void pump(
          stream,
          linkOf(stream, () => stream.end()),
          onFrame,
        )
      },
    })
    await new Promise<void>((resolve, reject) =>
      server.bindAsync(`127.0.0.1:${port}`, grpcJs.ServerCredentials.createInsecure(), (err) =>
        err ? reject(err) : resolve(),
      ),
    )
    return {
      stop: () => new Promise<void>((r) => (server.forceShutdown(), r())),
    }
  },

  async connect(port, onFrame) {
    const client = new WorkerLink(`127.0.0.1:${port}`, grpcJs.credentials.createInsecure())
    await new Promise<void>((resolve, reject) =>
      client.waitForReady(Date.now() + 2000, (err: Error | undefined) =>
        err ? reject(err) : resolve(),
      ),
    )
    const stream = client.Connect() as grpcJs.ClientDuplexStream<Frame, Frame>
    const link = linkOf(stream, () => {
      stream.end()
      client.close()
    })
    void pump(stream, link, onFrame)
    return link
  },
}
