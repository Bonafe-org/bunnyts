/** Child process: `bun server.ts <ws|grpc> <port>`. Echoes pings, counts log frames. */
import { grpc } from "./grpc.ts"
import { EMPTY, type OnFrame } from "./transport.ts"
import { ws } from "./ws.ts"

const transport = process.argv[2] === "grpc" ? grpc : ws
const port = Number(process.argv[3])

let logs = 0
let slow = false
let peakRss = 0
const sample = (): void => {
  const rss = process.memoryUsage().rss
  if (rss > peakRss) peakRss = rss
}
setInterval(sample, 50).unref()

const onFrame: OnFrame = async (frame, link) => {
  switch (frame.kind) {
    case "hello":
    case "ping":
      await link.send({ kind: "ack", seq: frame.seq, body: EMPTY })
      break
    case "slow":
      slow = frame.seq === 1
      logs = 0
      peakRss = 0
      break
    case "log":
      logs++
      // A consumer that needs 1 ms per 20 frames, e.g. writing them somewhere.
      if (slow && logs % 20 === 0) await Bun.sleep(1)
      break
    case "report": {
      sample()
      const body = new TextEncoder().encode(JSON.stringify({ logs, peakRss }))
      await link.send({ kind: "report", seq: frame.seq, body })
      break
    }
  }
}

await transport.serve(port, onFrame)
console.log("listening")
