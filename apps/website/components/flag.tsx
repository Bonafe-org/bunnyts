// The flag shown beside each language: small, simplified drawings of the country's flag.

import type { ReactNode } from "react"
import type { LocaleCode } from "@/lib/locales"

/** A five-pointed star centred on (cx, cy). */
function star(cx: number, cy: number, radius: number) {
  const points: string[] = []
  for (let index = 0; index < 10; index++) {
    const angle = (Math.PI / 5) * index - Math.PI / 2
    const reach = index % 2 === 0 ? radius : radius * 0.4
    points.push(
      `${(cx + Math.cos(angle) * reach).toFixed(2)},${(cy + Math.sin(angle) * reach).toFixed(2)}`,
    )
  }
  return points.join(" ")
}

/** Each drawing fills a 20×14 box. */
const FLAGS: Record<LocaleCode, ReactNode> = {
  en: (
    <>
      <rect width="20" height="14" fill="#fff" />
      {[0, 2, 4, 6, 8, 10, 12].map((y) => (
        <rect key={y} y={y * (14 / 13)} width="20" height={14 / 13} fill="#b22234" />
      ))}
      <rect width="9" height={7 * (14 / 13)} fill="#3c3b6e" />
    </>
  ),
  "pt-br": (
    <>
      <rect width="20" height="14" fill="#009c3b" />
      <path d="M10 1.6 18 7l-8 5.4L2 7Z" fill="#ffdf00" />
      <circle cx="10" cy="7" r="2.9" fill="#002776" />
    </>
  ),
  pt: (
    <>
      <rect width="20" height="14" fill="#da291c" />
      <rect width="8" height="14" fill="#046a38" />
      <circle cx="8" cy="7" r="2.6" fill="#ffe900" />
    </>
  ),
  "zh-cn": (
    <>
      <rect width="20" height="14" fill="#de2910" />
      <polygon points={star(4, 4, 2.6)} fill="#ffde00" />
      {[
        [7.6, 1.5],
        [9, 3.2],
        [9, 5.4],
        [7.6, 7],
      ].map(([x, y]) => (
        <polygon key={`${x}-${y}`} points={star(x!, y!, 0.8)} fill="#ffde00" />
      ))}
    </>
  ),
  ru: (
    <>
      <rect width="20" height="14" fill="#fff" />
      <rect y="4.67" width="20" height="4.67" fill="#0039a6" />
      <rect y="9.33" width="20" height="4.67" fill="#d52b1e" />
    </>
  ),
  hi: (
    <>
      <rect width="20" height="14" fill="#fff" />
      <rect width="20" height="4.67" fill="#ff9933" />
      <rect y="9.33" width="20" height="4.67" fill="#138808" />
      <circle cx="10" cy="7" r="1.7" fill="none" stroke="#000080" strokeWidth="0.5" />
    </>
  ),
}

export function Flag({ code }: { readonly code: LocaleCode }) {
  return (
    <svg viewBox="0 0 20 14" aria-hidden="true" className="site-flag">
      {FLAGS[code]}
    </svg>
  )
}
