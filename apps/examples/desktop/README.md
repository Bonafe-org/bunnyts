# my-bunny-app

A desktop app: a React page in a Tauri window, with its BunnyTS API inside.

Install [Rust and Tauri's system packages](https://tauri.app/start/prerequisites/) first.

```bash
bun install
bun run dev
```

## Layout

| Path                       | What it is                                               |
| -------------------------- | -------------------------------------------------------- |
| `src/api.ts`               | The API's routes, and who may call them                  |
| `src/sidecar.ts`           | The API as a program that the app starts                 |
| `src/app.ts`               | The same API as a server, for `build:remote`             |
| `src/contracts.ts`         | Schemas the API and the page use. Imports no server code |
| `ui/`                      | The page                                                 |
| `src-tauri/src/sidecar.rs` | Starts and stops the API                                 |
| `scripts/prepare.ts`       | Makes the icons and compiles the API, before each build  |

## Two ways to ship it

- **`bun run build`** packs the API into the app. It works offline, and people
  don't install Bun. Notes are kept in SQLite in the app's data folder.
- **`bun run build:remote`** leaves the API out. Set `VITE_API_URL` to your
  server's address, and put the same address in place of
  `https://api.example.com` in `src-tauri/remote.json`, or the window blocks
  the requests.

## Before you ship

- Change `identifier` and `productName` in `src-tauri/tauri.conf.json`. The
  identifier names the data folder, so it can't change later.
- Replace `src-tauri/icon.svg`, and delete `src-tauri/icons/`.
- Sign the app and the API. macOS also needs both notarized.
- For `build:remote`, replace the shared access key with your own sign-in.
