"use client"

/**
 * The live part of the Warren docs: the panel when a Warren answers on this machine,
 * and otherwise a short note that leaves the page's own text to do the presenting.
 */
import { Button, Card, Chip } from "@heroui/react"
import { DEFAULT_WARREN_URL, reachable } from "bunny-warren-panel/client"
import { WarrenPanel } from "bunny-warren-panel/panel"
import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"

/**
 * `ready`: Warren answers this page. `blocked`: something answers at the address but
 * not to this page, which is what a Warren without this origin listed looks like.
 * `absent`: nothing answers.
 */
type Probe = "checking" | "ready" | "blocked" | "absent"

async function probe(url: string, signal: AbortSignal): Promise<Exclude<Probe, "checking">> {
  if (await reachable(url, signal)) return "ready"
  try {
    // The answer is unreadable in this mode; that there was one is all that is asked.
    await fetch(`${url}/healthz`, {
      mode: "no-cors",
      cache: "no-store",
      credentials: "omit",
      signal,
    })
    return "blocked"
  } catch {
    return "absent"
  }
}

const NOTE: Record<Exclude<Probe, "ready">, { chip: string; title: string; text: string }> = {
  checking: {
    chip: "Checking",
    title: "Looking for a Warren on this machine",
    text: `Asking ${DEFAULT_WARREN_URL}.`,
  },
  absent: {
    chip: "Not connected",
    title: "No Warren found on this machine",
    text: `Nothing answers at ${DEFAULT_WARREN_URL}. This page goes on to explain what Warren is; with one running, a live panel appears here.`,
  },
  blocked: {
    chip: "Not allowed",
    title: "Something answers, but not to this page",
    text: `${DEFAULT_WARREN_URL} is up and does not list this page's origin. Start Warren with the line below, then check again.`,
  },
}

export function WarrenLive() {
  const [state, setState] = useState<Probe>("checking")
  // Someone with a Warren at another address can open the form anyway.
  const [forced, setForced] = useState(false)
  const [origin, setOrigin] = useState("")
  const connected = useRef(false)
  const running = useRef<AbortController | null>(null)

  const check = useCallback(async () => {
    // A live connection is the better evidence; do not replace the panel under it.
    if (connected.current) return
    running.current?.abort()
    const abort = new AbortController()
    running.current = abort
    const result = await probe(DEFAULT_WARREN_URL, abort.signal)
    if (!abort.signal.aborted && !connected.current) setState(result)
  }, [])

  useEffect(() => {
    setOrigin(window.location.origin)
    void check()
    // No timer: a refused probe is logged by the browser every time. Coming back to
    // the tab, typically after starting Warren, is when asking again is worth it.
    const onVisible = () => {
      if (document.visibilityState === "visible") void check()
    }
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("focus", onVisible)
    return () => {
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("focus", onVisible)
      running.current?.abort()
    }
  }, [check])

  if (state === "ready" || forced) {
    return (
      <section aria-label="Live Warren panel" className="warren-live mb-10 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <Chip size="sm" variant="soft" color={state === "ready" ? "success" : "default"}>
            {state === "ready" ? "Warren found" : "Manual"}
          </Chip>
          <span>
            {state === "ready"
              ? `A Warren answers at ${DEFAULT_WARREN_URL}. Your token goes to it, not to this site.`
              : "Enter the address of your Warren. Your token goes to it, not to this site."}
          </span>
        </div>
        <WarrenPanel
          onConnectionChange={(isConnected) => {
            connected.current = isConnected
          }}
        />
      </section>
    )
  }

  const note = NOTE[state]
  return (
    <section aria-label="Live Warren panel" className="warren-live mb-10">
      <Card>
        <Card.Header>
          <div className="flex flex-wrap items-center gap-2">
            <Chip size="sm" variant="soft" color={state === "blocked" ? "warning" : "default"}>
              {note.chip}
            </Chip>
            <Card.Title>{note.title}</Card.Title>
          </div>
          <Card.Description>{note.text}</Card.Description>
        </Card.Header>
        {state === "blocked" && origin !== "" ? (
          <Card.Content>
            <pre className="overflow-x-auto rounded-xl bg-surface-secondary px-3 py-2 font-mono text-xs">
              WARREN_CORS_ORIGINS={origin}
            </pre>
          </Card.Content>
        ) : null}
        <Card.Footer className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            isPending={state === "checking"}
            onPress={() => {
              setState("checking")
              void check()
            }}
          >
            Check again
          </Button>
          <Button size="sm" variant="tertiary" onPress={() => setForced(true)}>
            Use another address
          </Button>
          <Link href="/docs/warren/live#connect" className="ml-auto text-sm text-accent">
            How to connect
          </Link>
        </Card.Footer>
      </Card>
    </section>
  )
}
