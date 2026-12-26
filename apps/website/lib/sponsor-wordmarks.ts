import type { WordmarkPath } from "./integration-wordmarks"

export interface SponsorWordmark {
  readonly viewBox: string
  /** Optically balanced height in px for Silver tier tiles (Gold scales up automatically). */
  readonly height: number
  readonly paths: readonly WordmarkPath[]
}

/**
 * Official monochrome horizontal brand wordmarks for logo sponsors.
 * Keys match `LogoSponsor["slug"]`.
 */
export const SPONSOR_WORDMARKS: Readonly<Record<string, SponsorWordmark>> = {}
