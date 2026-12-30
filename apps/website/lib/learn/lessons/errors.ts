/** Exercise: turn an internal failure into an error a client can act on. */
import type { Exercise } from "../types"

const starter = `import {Bunny, createError, ok} from '@bunnyts/core';

const orders = new Map([['1', {id: '1', total: 4200}]]);

function loadOrder(id: string) {
  if (id === 'boom') throw new Error('connection refused at db-internal:5432');
  return orders.get(id);
}

export default new Bunny().get('/orders/:id', ({params}) => {
  const order = loadOrder(params.id);
  // A missing order should be a 404 the client can act on: code "order_not_found",
  // and a "fix" that says what to do next. Use createError({ status, code, message, fix }).
  if (!order) throw new Error('order ' + params.id + ' missing from db-internal:5432');
  return ok(order);
});
`

const solution = `import {Bunny, createError, ok} from '@bunnyts/core';

const orders = new Map([['1', {id: '1', total: 4200}]]);

function loadOrder(id: string) {
  if (id === 'boom') throw new Error('connection refused at db-internal:5432');
  return orders.get(id);
}

export default new Bunny().get('/orders/:id', ({params}) => {
  const order = loadOrder(params.id);
  if (!order) {
    throw createError({
      status: 404,
      code: 'order_not_found',
      message: 'No order has that id.',
      fix: 'List your orders with GET /orders and use an id from that list.'
    });
  }
  return ok(order);
});
`

export const errors: Exercise = {
  starter: { entry: "src/app.ts", files: { "src/app.ts": starter } },
  solution: { entry: "src/app.ts", files: { "src/app.ts": solution } },
  checks: [
    {
      label: "GET /orders/1 answers 200 with the order",
      request: { method: "GET", path: "/orders/1", headers: {} },
      expect: { status: 200, json: { id: "1", total: 4200 } },
    },
    {
      label: 'GET /orders/7 answers 404 with code "order_not_found"',
      request: { method: "GET", path: "/orders/7", headers: {} },
      expect: {
        status: 404,
        json: { error: { status: 404, code: "order_not_found" } },
        bodyExcludes: "db-internal",
      },
    },
    {
      label: "An unexpected failure is still a 500 that says nothing internal",
      request: { method: "GET", path: "/orders/boom", headers: {} },
      expect: { status: 500, bodyExcludes: "db-internal" },
    },
  ],
}
