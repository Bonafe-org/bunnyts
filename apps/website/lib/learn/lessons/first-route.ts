/** Exercise: add a route with a path parameter. */
import type { Exercise } from "../types"

const starter = `import {Bunny, ok} from '@bunnyts/core';

export default new Bunny()
  // Add GET /hello/:name to this chain. It answers {hello: <name>}.
  .get('/health', () => ok({ok: true}));
`

const solution = `import {Bunny, ok} from '@bunnyts/core';

export default new Bunny()
  .get('/health', () => ok({ok: true}))
  .get('/hello/:name', ({params}) => ok({hello: params.name}));
`

export const firstRoute: Exercise = {
  starter: { entry: "src/app.ts", files: { "src/app.ts": starter } },
  solution: { entry: "src/app.ts", files: { "src/app.ts": solution } },
  checks: [
    {
      label: "GET /health still answers { ok: true }",
      request: { method: "GET", path: "/health", headers: {} },
      expect: { status: 200, json: { ok: true } },
    },
    {
      label: 'GET /hello/ada answers { hello: "ada" }',
      request: { method: "GET", path: "/hello/ada", headers: {} },
      expect: { status: 200, json: { hello: "ada" } },
    },
    {
      label: "The name comes from the path, not from the code",
      request: { method: "GET", path: "/hello/grace", headers: {} },
      expect: { status: 200, json: { hello: "grace" } },
    },
  ],
}
