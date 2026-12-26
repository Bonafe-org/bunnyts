export const SPONSOR_URL = "https://github.com/Bonafe-org/bunnyts"

/**
 * Sponsor tiers (prices are managed on GitHub Sponsors):
 * - `platinum`: $500+/mo — top featured wordmark row + docs banner
 * - `gold`: $250+/mo — featured wordmark row + docs banner
 * - `silver`: $100+/mo — wordmark row
 * - `one-time`: non-recurring contributions — wordmark row only
 * - `backer`: $5+/mo — individual supporter grid
 */
export type SponsorTier = "platinum" | "gold" | "silver" | "one-time" | "backer"

export interface LogoSponsor {
  readonly slug: string
  readonly name: string
  readonly tier: Exclude<SponsorTier, "backer">
  readonly url: string
  readonly tagline?: string
  /** Optional fallback image URL when no inline SVG exists in `SPONSOR_WORDMARKS`. */
  readonly logoUrl?: string
}

export interface IndividualSponsor {
  readonly login: string
  readonly name: string
  readonly tier: "backer"
  readonly url: string
  readonly avatarUrl: string
}

/**
 * BunnyTS has no sponsorship programme yet, so both lists are empty and the
 * homepage does not render the section. Hyper's sponsors support the upstream
 * project and are credited there, not here.
 */
export const LOGO_SPONSORS: readonly LogoSponsor[] = []

export const BACKER_SPONSORS: readonly IndividualSponsor[] = []

export const PLATINUM_SPONSORS = LOGO_SPONSORS.filter((sponsor) => sponsor.tier === "platinum")
export const GOLD_SPONSORS = LOGO_SPONSORS.filter((sponsor) => sponsor.tier === "gold")
export const SILVER_SPONSORS = LOGO_SPONSORS.filter((sponsor) => sponsor.tier === "silver")
export const ONE_TIME_SPONSORS = LOGO_SPONSORS.filter((sponsor) => sponsor.tier === "one-time")
export const FEATURED_SPONSORS: readonly LogoSponsor[] = [...PLATINUM_SPONSORS, ...GOLD_SPONSORS]
