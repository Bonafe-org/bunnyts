// The landing page's text, by locale.

import type { LocaleCode } from "../locales"
import { en } from "./en"
import { hi } from "./hi"
import { pt } from "./pt"
import { ptBR } from "./pt-br"
import { ru } from "./ru"
import type { LandingCopy } from "./types"
import { zhCN } from "./zh-cn"

export type * from "./types"
export { fill } from "./format"

export const LANDING_COPY: Readonly<Record<LocaleCode, LandingCopy>> = {
  en,
  "pt-br": ptBR,
  pt,
  "zh-cn": zhCN,
  ru,
  hi,
}

export function landingCopy(locale: LocaleCode): LandingCopy {
  return LANDING_COPY[locale]
}
