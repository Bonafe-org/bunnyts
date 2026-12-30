"use client"

import { track } from "@vercel/analytics"
import { Check, Copy } from "lucide-react"
import { useState } from "react"

export function CopyButton({
  text,
  label,
  filename,
  labels,
}: {
  readonly text: string
  readonly label: string
  readonly filename?: string
  /** The button's visible text in another language; English when left out. */
  readonly labels?: { readonly copy: string; readonly copied: string }
}) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      track("copy_code", {
        filename: filename ?? "code",
        path: window.location.pathname,
      })
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={label}
      className="inline-flex cursor-pointer items-center gap-1 font-mono text-[11px] text-zinc-500 transition-colors hover:text-white"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-white" />
          <span className="text-white">{labels?.copied ?? "Copied"}</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" />
          <span>{labels?.copy ?? "Copy"}</span>
        </>
      )}
    </button>
  )
}
