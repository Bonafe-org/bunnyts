# Hosting bunny.bonafe.org

`https://bunny.bonafe.org` is the canonical BunnyTS hostname. One Next.js app
(`apps/website`) serves everything on it:

| Path                                                          | What it is                                            |
| ------------------------------------------------------------- | ----------------------------------------------------- |
| `/`, `/docs/**`                                               | Site and documentation                                |
| `/r/index.json`, `/r/<name>.json`, `/r/<name>@<version>.json` | The component registry the `bunny` CLI reads          |
| `/schema.json`, `/schema/*.json`                              | JSON Schemas for `bunny.config.json` and the registry |
| `/mcp`                                                        | Registry MCP server for coding agents                 |
| `/llms.txt`, `/llms-full.txt`, `/docs/**.md`                  | Agent-readable docs                                   |
| `/og/<slug>`                                                  | Social cards                                          |

The hostname is set in one place, `SITE_URL` in `apps/website/lib/site.ts`, and
the CLI's default registry is `DEFAULT_REGISTRY_URL` in
`packages/cli/src/config/types.ts`. Both already point at `bunny.bonafe.org`.

**Nothing is deployed yet.** Until the steps below are done, the hostname does
not resolve. The CLI still works, because every release bundles an offline
snapshot of the registry and falls back to it when the registry is unreachable.

## What has to be set up

1. **Host the app.** Any host that runs Next.js works. `apps/website/vercel.json`
   is a working Vercel configuration: set the project root to `apps/website`, and
   the build command there (`bun run vercel-build`) regenerates the registry
   snapshot from `packages/` before `next build`. Bun 1.5 or later must be
   available at build time.
2. **Point DNS at it.** In the `bonafe.org` zone, add a record for the `bunny`
   subdomain as your host instructs — for Vercel, a `CNAME` from `bunny` to the
   target shown in the project's domain settings. Add `bunny.bonafe.org` as a
   domain on the project so a certificate is issued.
3. **Serve HTTPS only.** The CLI refuses a registry URL that is not `https://`
   (loopback excepted) and refuses redirects, so the apex of the hostname must
   answer directly over HTTPS rather than redirect from another host.
4. **Check it.**

   ```bash
   curl -fsS https://bunny.bonafe.org/r/index.json | head -c 200
   curl -fsS https://bunny.bonafe.org/schema.json | head -c 200
   bunx bunny doctor
   ```

   `bunny doctor` checks the live registry without falling back to the bundled
   snapshot, so a pass there proves the deployed registry is being read.

## Analytics

`apps/website` imports `@vercel/analytics`. It sends nothing unless the site is
deployed on Vercel with Analytics enabled; on another host, remove the
`<Analytics />` element from `app/layout.tsx` and the `track()` calls.

## Using a different registry

The registry URL is not hard-wired into projects. Set `registryUrl` in
`bunny.config.json`, or `BUNNY_REGISTRY_URL` in the environment, to read from a
mirror or a preview deployment.
