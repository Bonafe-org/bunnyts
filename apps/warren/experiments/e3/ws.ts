import { pack, unpack } from "msgpackr"
import type { Frame, Link, OnFrame, Transport } from "./transport.ts"

const HIGH_WATER = 1024 * 1024

export const ws: Transport = {
  name: "ws",

  async serve(port, onFrame) {
    const server = Bun.serve<{ link: Link }>({
      hostname: "127.0.0.1",
      port,
      fetch(req, srv) {
        return srv.upgrade(req, { data: { link: undefined as unknown as Link } })
          ? undefined
          : new Response("upgrade required", { status: 426 })
      },
      websocket: {
        maxPayloadLength: 4 * 1024 * 1024,
        open(socket) {
          let drained: (() => void) | null = null
          socket.data.link = {
            async send(frame) {
              // -1 means the frame was queued because the socket is backed up.
              if (socket.sendBinary(pack(frame)) === -1) {
                await new Promise<void>((r) => (drained = r))
              }
            },
            close: () => socket.close(),
            closed: new Promise<void>(() => {}),
          }
          ;(socket.data as { drain?: () => void }).drain = () => {
            drained?.()
            drained = null
          }
        },
        drain(socket) {
          ;(socket.data as { drain?: () => void }).drain?.()
        },
        message(socket, data) {
          // Bun delivers messages as they arrive and offers no way to pause the socket,
          // so in-order handling needs a queue. Its length is the missing backpressure.
          const d = socket.data as unknown as { tail?: Promise<void>; link: Link }
          const frame = unpack(data as Buffer) as Frame
          d.tail = (d.tail ?? Promise.resolve()).then(() => onFrame(frame, d.link))
        },
      },
    })
    return { stop: () => server.stop(true) }
  },

  async connect(port, onFrame) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`)
    socket.binaryType = "arraybuffer"
    let done!: () => void
    const closed = new Promise<void>((r) => (done = r))
    const link: Link = {
      async send(frame) {
        socket.send(pack(frame) as unknown as ArrayBuffer)
        while (socket.bufferedAmount > HIGH_WATER) await Bun.sleep(1)
      },
      close: () => socket.close(),
      closed,
    }
    socket.onmessage = (ev) =>
      void onFrame(unpack(new Uint8Array(ev.data as ArrayBuffer)) as Frame, link)
    socket.onclose = () => done()
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve()
      socket.onerror = () => {
        done()
        reject(new Error("ws connect failed"))
      }
    })
    return link
  },
}
