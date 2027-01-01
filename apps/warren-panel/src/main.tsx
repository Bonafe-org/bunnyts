/** Entry of the standalone page served on this machine. */
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { WarrenPanel } from "./ui/panel.tsx"

/** The first Warren this page was started for, when its own server says which. */
async function configuredUrl(): Promise<string | undefined> {
  try {
    const res = await fetch("/config.json", { cache: "no-store" })
    const config: unknown = res.ok ? await res.json() : null
    const first = (config as { warrenUrls?: unknown } | null)?.warrenUrls
    return Array.isArray(first) && typeof first[0] === "string" ? first[0] : undefined
  } catch {
    return undefined
  }
}

const defaultUrl = await configuredUrl()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
      <h1 className="text-2xl font-semibold">Bunny Warren</h1>
      <WarrenPanel {...(defaultUrl !== undefined && { defaultUrl })} />
    </main>
  </StrictMode>,
)
