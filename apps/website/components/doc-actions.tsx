"use client"

import { track } from "@vercel/analytics"
import { ArrowUpRight, Check, Copy } from "lucide-react"
import { useState } from "react"
import { AudienceToggle } from "./audience-context"
import { useUi } from "./i18n/locale-context"

/** Copies the page's Markdown twin, fetched on demand so the page itself does not carry it. */
export function DocActions({ mdHref }: { readonly mdHref: string }) {
  const [copied, setCopied] = useState(false)
  const { copyMarkdown: copyLabel, copiedMarkdown } = useUi().copy.doc

  const copyMarkdown = async () => {
    try {
      const markdown = fetch(mdHref).then((res) => {
        if (!res.ok) throw new Error(`${mdHref} answered ${res.status}`)
        return res.text()
      })
      // Safari only allows a clipboard write inside the click, so hand it the pending text.
      if (typeof ClipboardItem === "undefined") {
        await navigator.clipboard.writeText(await markdown)
      } else {
        const blob = markdown.then((text) => new Blob([text], { type: "text/plain" }))
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })])
      }
      track("copy_markdown", {
        mdHref,
        path: window.location.pathname,
      })
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard or network unavailable
    }
  }

  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <AudienceToggle size="sm" />
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={copyMarkdown}
          className="inline-flex cursor-pointer items-center gap-1.5 border border-white/10 bg-bg-deep px-2.5 py-1 font-mono text-[11px] text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-white" />
              <span className="text-white">{copiedMarkdown}</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3 text-zinc-400" />
              <span>{copyLabel}</span>
            </>
          )}
        </button>
        <a
          href={mdHref}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 border border-white/10 bg-bg-deep px-2.5 py-1 font-mono text-[11px] text-zinc-400 transition-colors hover:border-white/25 hover:text-white"
        >
          <span>.md</span>
          <ArrowUpRight className="h-3 w-3" />
        </a>
      </div>
    </div>
  )
}
