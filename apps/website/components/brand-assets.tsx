// SVG downloads shared by the header context menu and footer.
"use client"

import { Download } from "lucide-react"
import Link from "next/link"
import type { MouseEvent } from "react"
import { ICON_EYE_PATH, ICON_PATH, ICON_SIZE } from "./hero-mark"

const menuId = "brand-assets"
const assets = [
  { name: "Bone wordmark", src: "/brand/bunny-wordmark.svg" },
  { name: "Ink wordmark", src: "/brand/bunny-wordmark-ink.svg" },
  { name: "Color icon", src: "/icon.svg", filename: "bunny-icon.svg" },
  { name: "Mono icon", src: "/brand/bunny-icon-mono.svg" },
]

function openAssets(event: MouseEvent<HTMLElement>) {
  const menu = document.getElementById(menuId)
  if (!menu?.showPopover) return
  event.preventDefault()
  event.currentTarget.focus({ preventScroll: true })
  menu.showPopover()

  const trigger = event.currentTarget.getBoundingClientRect()
  const atPointer = event.type === "contextmenu" && (event.clientX || event.clientY)
  const x = atPointer ? event.clientX : trigger.left
  const y = atPointer ? event.clientY : trigger.bottom + 4
  const above = (atPointer ? event.clientY : trigger.top - 4) - menu.offsetHeight
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8))}px`
  menu.style.top = `${Math.max(8, y + menu.offsetHeight + 8 > innerHeight ? above : y)}px`
  menu.querySelector("a")?.focus({ preventScroll: true })
}

export function BunnyLogo({ href = "/" }: { readonly href?: string } = {}) {
  return (
    <Link
      href={href}
      aria-label="BunnyTS home"
      aria-controls={menuId}
      title="BunnyTS — Right-click for brand assets"
      className="inline-flex items-center gap-2.5 font-mono text-sm font-semibold tracking-[0.18em] text-white transition-opacity hover:opacity-75"
      onContextMenu={openAssets}
    >
      <svg viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`} aria-hidden="true" className="size-5">
        <path d={ICON_PATH} className="fill-fg" />
        <path d={ICON_EYE_PATH} className="fill-blood" />
      </svg>
      <span>
        BUNNY<span className="text-blood">TS</span>
      </span>
    </Link>
  )
}

export function BrandAssetsButton({ label = "Brand assets" }: { readonly label?: string } = {}) {
  return (
    <button
      type="button"
      aria-haspopup="menu"
      aria-controls={menuId}
      className="cursor-pointer text-left text-zinc-400 transition-colors hover:text-white"
      onClick={openAssets}
    >
      {label}
    </button>
  )
}

export function BrandAssetsMenu() {
  return (
    <div
      id={menuId}
      popover="auto"
      role="menu"
      aria-label="Download brand assets"
      className="fixed inset-auto m-0 w-56 max-w-[calc(100vw-1rem)] border border-white/10 bg-surface p-1 text-fg shadow-xl"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.hidePopover()
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault()
          event.currentTarget.hidePopover()
          return
        }
        const links = Array.from(event.currentTarget.querySelectorAll("a"))
        const index = links.findIndex((link) => link === event.target)
        const positions: Record<string, number> = {
          ArrowDown: (index + 1) % links.length,
          ArrowUp: (index + links.length - 1) % links.length,
          Home: 0,
          End: links.length - 1,
        }
        const next = positions[event.key]
        if (next === undefined) return
        event.preventDefault()
        links[next]?.focus()
      }}
    >
      {assets.map(({ name, src, filename }) => (
        <a
          key={src}
          role="menuitem"
          tabIndex={-1}
          href={src}
          download={filename ?? true}
          aria-label={`Download ${name} SVG`}
          className="flex items-center gap-2.5 px-3 py-2 text-sm outline-none hover:bg-white/6 focus-visible:bg-white/6"
          onClick={(event) => event.currentTarget.parentElement?.hidePopover()}
        >
          <Download size={14} className="text-fg-muted" />
          {name}
          <span className="ml-auto font-mono text-[10px] text-fg-muted">SVG</span>
        </a>
      ))}
    </div>
  )
}
