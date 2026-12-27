import type { NextConfig } from "next"
import { apiUrl } from "./lib/env.ts"

const config: NextConfig = {
  poweredByHeader: false,
  // Browser requests stay on this origin, so the session cookie is first-party.
  rewrites: async () => [{ source: "/api/:path*", destination: `${apiUrl}/:path*` }],
}

export default config
