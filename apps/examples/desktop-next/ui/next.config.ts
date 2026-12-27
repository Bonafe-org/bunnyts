import type { NextConfig } from "next"

/** Only files: a Tauri window has no Next.js server behind it. */
const config: NextConfig = { output: "export" }

export default config
