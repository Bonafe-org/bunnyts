/** The playground's sandboxed frame: a static document under a policy that isolates it. */
import { SANDBOX_HOST_HTML, sandboxContentSecurityPolicy } from "@/lib/playground/sandbox-host"

export const dynamic = "force-static"

export async function GET(): Promise<Response> {
  return new Response(SANDBOX_HOST_HTML, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": await sandboxContentSecurityPolicy(),
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
    },
  })
}
