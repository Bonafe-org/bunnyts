/** Exercise: describe a route and serve the OpenAPI document generated from it. */
import type { Exercise } from "../types"

const starter = `import {Bunny, created} from '@bunnyts/core';
import {openapiHandlers} from '@bunnyts/openapi';
import {valibotConverter} from '@bunnyts/openapi-valibot';
import * as v from 'valibot';

const createUserBody = v.object({email: v.pipe(v.string(), v.email())});

// 1. Give the route a summary: add meta: {summary: 'Create user'} next to body.
const api = new Bunny().post('/users', {body: createUserBody}, ({body}) =>
  created({id: 'u_1', email: body.email})
);

const oa = openapiHandlers(api.build(), {
  title: 'Learn API',
  version: '1.0.0',
  specUrl: '/openapi.json',
  converters: [valibotConverter]
});

// 2. Serve the document: add GET /openapi.json that answers oa.spec(req).

export default api;
`

const solution = `import {Bunny, created} from '@bunnyts/core';
import {openapiHandlers} from '@bunnyts/openapi';
import {valibotConverter} from '@bunnyts/openapi-valibot';
import * as v from 'valibot';

const createUserBody = v.object({email: v.pipe(v.string(), v.email())});

const api = new Bunny().post(
  '/users',
  {body: createUserBody, meta: {summary: 'Create user'}},
  ({body}) => created({id: 'u_1', email: body.email})
);

const oa = openapiHandlers(api.build(), {
  title: 'Learn API',
  version: '1.0.0',
  specUrl: '/openapi.json',
  converters: [valibotConverter]
});

api.get('/openapi.json', ({req}) => oa.spec(req));

export default api;
`

export const openapi: Exercise = {
  starter: { entry: "src/app.ts", files: { "src/app.ts": starter } },
  solution: { entry: "src/app.ts", files: { "src/app.ts": solution } },
  checks: [
    {
      label: "POST /users still creates a user",
      request: {
        method: "POST",
        path: "/users",
        headers: { "content-type": "application/json" },
        body: '{"email":"ada@example.com"}',
      },
      expect: { status: 201, json: { email: "ada@example.com" } },
    },
    {
      label: "GET /openapi.json answers with the document",
      request: { method: "GET", path: "/openapi.json", headers: {} },
      expect: { status: 200, json: { info: { title: "Learn API", version: "1.0.0" } } },
    },
    {
      label: 'The document describes POST /users as "Create user"',
      request: { method: "GET", path: "/openapi.json", headers: {} },
      expect: { status: 200, json: { paths: { "/users": { post: { summary: "Create user" } } } } },
    },
  ],
}
