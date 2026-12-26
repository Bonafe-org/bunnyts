import { Bunny, ok } from "@bunnyts/core"

export default new Bunny()
  .get("/health", () => ({ ok: true, at: new Date().toISOString() }))
  .get("/hello/:name", ({ params }) => ok({ message: `Hello, ${params.name}!` }))
