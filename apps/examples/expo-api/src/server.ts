import { buildApp } from "./app.ts"

const app = buildApp({
  onReport: (report) => console.log("self-test report", JSON.stringify(report)),
})
// All interfaces, so a phone or an emulator on the same network can reach it.
const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  hostname: "0.0.0.0",
  idleTimeout: 30,
  fetch: app.fetch,
  ...(app.websocket && { websocket: app.websocket }),
})
console.log(`expo example API on ${server.url}`)
