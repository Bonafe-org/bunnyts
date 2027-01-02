"use client"

/** What every view of the lab needs: its words, its number formats and the colors of its code. */
import { createContext, type ReactNode, useContext, useMemo } from "react"
import type { LabCopy } from "@/lib/akasha/copy/types"
import { createFormatter, type Formatter } from "@/lib/akasha/format"
import type { TokenColor } from "@/lib/akasha/model"

interface LabValue {
  readonly copy: LabCopy
  readonly format: Formatter
  readonly palette: readonly TokenColor[]
}

const LabContext = createContext<LabValue | undefined>(undefined)

export function LabProvider({
  copy,
  tag,
  palette,
  children,
}: {
  readonly copy: LabCopy
  readonly tag: string
  readonly palette: readonly TokenColor[]
  readonly children: ReactNode
}) {
  const value = useMemo(
    () => ({ copy, palette, format: createFormatter(tag) }),
    [copy, tag, palette],
  )
  return <LabContext.Provider value={value}>{children}</LabContext.Provider>
}

export function useLab(): LabValue {
  const value = useContext(LabContext)
  if (value === undefined) throw new Error("useLab needs a LabProvider above it")
  return value
}
