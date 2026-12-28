# my-bunny-app

A BunnyTS API with a Next.js frontend built from [HeroUI](https://heroui.com) components,
in one repository and two deployables.

```bash
bun install
bun run dev
```

Open <http://localhost:3000> and sign in as `demo@example.com` with the password
`demo-password`. That account exists only outside production.

## Layout

| Path               | What it is                                                     |
| ------------------ | -------------------------------------------------------------- |
| `src/app.ts`       | The API, on port 3001                                          |
| `src/router.ts`    | Its routes, as an object. The web client is typed from it      |
| `src/contracts.ts` | Schemas both sides use. Imports no server code                 |
| `web/`             | The Next.js app, on port 3000                                  |
| `web/lib/api`      | The typed client, once for the browser and once for the server |
| `web/app`          | The pages, built from `@heroui/react` and Tailwind CSS v4      |

The theme is light. For a dark page, add `className="dark"` to `<html>` in
`web/app/layout.tsx`.

## How the two talk

- **From the browser**, requests go to `/api/*` on the web app's own origin, and
  Next.js forwards them to the API. Cookies stay first-party and no CORS is needed.
- **From a Server Component**, requests go straight to `API_URL` with the visitor's
  cookie and a request id.
- **The API owns the session.** Next.js asks it who is signed in and never reads
  the session cookie itself.

`web/lib/api/routes.json` lists the method and path of each route, so the browser
bundle doesn't import the server. `bun run routes` rewrites it, and a test fails
when it's out of date.

## Before production

- Set `SESSION_SECRET` (32 bytes or more) for the API, and `API_URL` for the web
  app. Next.js reads `API_URL` when it **builds**, because rewrites are fixed then.
- Replace `src/store.ts`, which keeps everything in memory.
- Add rate limiting to the login route: `bunx bunny add rate-limit`.
