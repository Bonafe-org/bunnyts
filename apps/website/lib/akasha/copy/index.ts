/** The lab's words in each language. Server only: a page is sent one of them. */
import type { LocaleCode } from "../../locales"
import { copy as en } from "./en"
import { copy as hi } from "./hi"
import { copy as pt } from "./pt"
import { copy as ptBr } from "./pt-br"
import { copy as ru } from "./ru"
import type { LabCopy } from "./types"
import { copy as zhCn } from "./zh-cn"

const COPY: Readonly<Record<LocaleCode, LabCopy>> = { en, "pt-br": ptBr, pt, "zh-cn": zhCn, ru, hi }

export const labCopy = (locale: LocaleCode): LabCopy => COPY[locale]
