"use client"

/** The header's search button and the Ctrl/Cmd+K and `/` shortcuts that open the palette. */
import { Search } from "lucide-react"
import dynamic from "next/dynamic"
import { useEffect, useState } from "react"
import { useUi } from "@/components/i18n/locale-context"

const CommandPalette = dynamic(() => import("./command-palette"), { ssr: false })

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  )
}

export function SearchTrigger() {
  const [open, setOpen] = useState(false)
  const { search, searchLabel } = useUi().copy.header
  // The palette's code is fetched the first time it is needed, then stays mounted.
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k"
      const slash = event.key === "/" && !isTyping(event.target)
      if (!shortcut && !slash) return
      event.preventDefault()
      setLoaded(true)
      setOpen((current) => (shortcut ? !current : true))
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  return (
    <>
      <button
        type="button"
        className="p-search-trigger"
        aria-label={searchLabel}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => {
          setLoaded(true)
          setOpen(true)
        }}
      >
        <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        <span className="p-search-trigger-label">{search}</span>
        <kbd aria-hidden="true">Ctrl K</kbd>
      </button>
      {loaded ? <CommandPalette open={open} onOpenChange={setOpen} /> : null}
    </>
  )
}
