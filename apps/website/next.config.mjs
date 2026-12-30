import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { wgslTurbopackRule } from "@vgpu/wgsl/next"

const __dirname = dirname(fileURLToPath(import.meta.url))

/**
 * `apps/website/` lives in a Bun workspace — its `next` install resolves up
 * to the repo root's hoisted `node_modules`. Pin `outputFileTracingRoot` so
 * the Next.js CLI doesn't probe parent directories looking for a second
 * lockfile.
 *
 * @type {import("next").NextConfig}
 */
/** The languages with a URL prefix; `lib/locales.ts` is the list, and `i18n.test.ts` compares. */
const LOCALE = ":locale(pt-br|pt|zh-cn|ru|hi)"

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    // AVIF first, WebP for browsers without it; a month in the cache, since the files are static.
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 2592000,
  },
  outputFileTracingRoot: join(__dirname, "../.."),
  async headers() {
    return [
      {
        source: "/fonts/:path*",
        headers: [
          { key: "cache-control", value: "public, max-age=604800, stale-while-revalidate=86400" },
        ],
      },
    ]
  },
  async redirects() {
    return [
      {
        source: "/registry",
        destination: "/docs/packages",
        permanent: true,
      },
      {
        source: "/c/:name",
        destination: "/docs/packages/:name",
        permanent: true,
      },
    ]
  },
  async rewrites() {
    return [
      {
        source: "/docs.md",
        destination: "/api/docs-md",
      },
      {
        source: "/docs/:path*.md",
        destination: "/api/docs-md/:path*",
      },
      {
        source: "/learn.md",
        destination: "/api/learn-md",
      },
      {
        source: "/learn/:path*.md",
        destination: "/api/learn-md/:path*",
      },
      {
        source: `/${LOCALE}/docs.md`,
        destination: "/:locale/md/docs",
      },
      {
        source: `/${LOCALE}/docs/:path*.md`,
        destination: "/:locale/md/docs/:path*",
      },
      {
        source: `/${LOCALE}/learn.md`,
        destination: "/:locale/md/learn",
      },
      {
        source: `/${LOCALE}/learn/:path*.md`,
        destination: "/:locale/md/learn/:path*",
      },
    ]
  },
  turbopack: {
    rules: {
      "*.wgsl": wgslTurbopackRule({ minify: true }),
    },
  },
  webpack(config) {
    config.module ??= {}
    config.module.rules ??= []
    config.module.rules.push({
      test: /\.wgsl$/,
      loader: "@vgpu/wgsl/loader-webpack",
      options: { minify: true },
    })
    return config
  },
}

export default nextConfig
