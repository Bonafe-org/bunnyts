# Hosting bunnyts.bonafe.org

`https://bunnyts.bonafe.org` is the canonical BunnyTS hostname. One Next.js app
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
`packages/cli/src/config/types.ts`. Both already point at `bunnyts.bonafe.org`.

Three other names redirect to it and keep the path: `bunny.bonafe.org`,
`bunnyts.bonafé.org`, and `bunny.bonafé.org`. The last two are written with
`xn--bonaf-fsa.org` in configuration. The redirects are in
`apps/website/vercel.json`. Don't use these names as a `registryUrl`, because
the CLI refuses redirects.

If the site is down, the CLI still works: every release bundles an offline
snapshot of the registry and falls back to it.

## How it is set up

1. **Host the app.** Any host that runs Next.js works. `apps/website/vercel.json`
   is a working Vercel configuration: set the project root to `apps/website`, and
   the build command there (`bun run vercel-build`) regenerates the registry
   snapshot from `packages/` before `next build`. Bun must be available at build
   time. Vercel's build image chooses its own version (1.3.14 on 2026-12-30, which
   builds the site); the repository itself is developed and tested on Bun 1.5.
   On Vercel the project needs these settings:

   | Setting                               | Value                                                        |
   | ------------------------------------- | ------------------------------------------------------------ |
   | Git repository                        | not connected; deploys are manual, from `main`               |
   | Root Directory                        | `apps/website`                                               |
   | Framework, install and build commands | left to `apps/website/vercel.json`                           |
   | Environment variable                  | `HEROUI_AUTH_TOKEN`, for Production and Preview, as a secret |

   The site uses HeroUI Pro. `@heroui-pro/react` downloads its licensed files in a
   postinstall script, which reads `HEROUI_AUTH_TOKEN`; the root `package.json` lists it
   under `trustedDependencies` so Bun runs that one script. Without the token the script
   exits quietly and `next build` fails later, on a missing `@heroui-pro/react` import.
   GitHub Actions needs the same value as a repository secret of the same name.

   To publish, wait for CI to pass on `main`, then deploy from the repository root (not
   from `apps/website`, because the Root Directory setting is applied on top of it):

   ```bash
   bunx vercel deploy                # preview
   bunx vercel deploy --prod         # production
   ```

2. **Point DNS at it.** Both zones use Vercel's nameservers, so adding the four
   names as domains on the project is enough. Vercel issues the certificates.
3. **Serve HTTPS only.** The CLI refuses a registry URL that is not `https://`
   (loopback excepted) and refuses redirects, so the apex of the hostname must
   answer directly over HTTPS rather than redirect from another host.
4. **Check it.**

   ```bash
   curl -fsS https://bunnyts.bonafe.org/r/index.json | head -c 200
   curl -fsS https://bunnyts.bonafe.org/schema.json | head -c 200
   bunx bunny doctor
   ```

   `bunny doctor` checks the live registry without falling back to the bundled
   snapshot, so a pass there proves the deployed registry is being read.

## Analytics

`apps/website` imports `@vercel/analytics`. It sends nothing unless the site is
deployed on Vercel with Analytics enabled; on another host, remove the
`<Analytics />` element from `components/root-document.tsx` and the `track()` calls.

## Using a different registry

The registry URL is not hard-wired into projects. Set `registryUrl` in
`bunny.config.json`, or `BUNNY_REGISTRY_URL` in the environment, to read from a
mirror or a preview deployment.
