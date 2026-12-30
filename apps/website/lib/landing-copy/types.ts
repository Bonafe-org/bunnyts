// The shape of the landing page's text in one language. Every locale provides all of it.

/** The benchmark suites the performance chapter steps through. */
export type SuiteId = "plaintext" | "json" | "realWorld" | "memory" | "bundle"

/** The steps of the getting-started walkthrough, in order. */
export type StepId = "setup" | "routes" | "test" | "client" | "openapi" | "mcp" | "build"

/** What a featured package is for; the ecosystem chapter groups by it. */
export type CategoryId = "Security" | "Performance" | "API" | "Tools" | "AI"

export interface SectionCopy {
  readonly eyebrow: string
  readonly title: string
  readonly body: string
  /** The link at the foot of the section, onward to the next one. */
  readonly discover: string
}

export interface FooterCopy {
  readonly tagline: string
  readonly navLabel: string
  readonly framework: string
  readonly agents: string
  readonly community: string
  readonly docs: string
  readonly packages: string
  readonly comparison: string
  readonly benchmarks: string
  readonly examples: string
  readonly agentRules: string
  readonly registryMcp: string
  readonly issues: string
  readonly migrating: string
  readonly brandAssets: string
  /** `{studio}` is the name of the studio that built the site. `builtOn` follows it in the same sentence. */
  readonly builtBy: string
  /** `{upstream}` is the name of the project BunnyTS is built on. */
  readonly builtOn: string
}

export interface NavCopy {
  readonly performance: string
  readonly getStarted: string
  readonly ecosystem: string
  readonly docs: string
  readonly packages: string
  readonly menu: string
  readonly language: string
}

export interface CopyLabels {
  readonly copy: string
  readonly copied: string
  readonly copyCode: string
  /** `{command}` is the command that will be copied. */
  readonly copyCommand: string
  readonly commandCopied: string
}

export interface PerformanceCopy {
  readonly eyebrow: string
  readonly suites: Readonly<
    Record<
      SuiteId,
      {
        readonly label: string
        /** The measured figure in a sentence; `{value}` is the formatted number. */
        readonly measure: string
      }
    >
  >
  /** Where BunnyTS places: `{rank}` of `{count}`, with `{suffix}` the ordinal ending of the rank. */
  readonly standing: string
  /** Ordinal endings by plural category, for languages that write "1st", "2nd". */
  readonly ordinalSuffix: Readonly<Partial<Record<Intl.LDMLPluralRule, string>>>
  /** Placeholders: `{cpu}`, `{bun}`, `{node}`, `{workers}`, `{connections}`. */
  readonly footnote: string
  readonly method: string
}

export interface MotionCopy {
  readonly reduce: string
  readonly restore: string
}

export interface LandingCopy {
  readonly meta: {
    /** The headline without its closing period, for the page title. */
    readonly headline: string
    readonly description: string
  }
  readonly nav: NavCopy
  readonly hero: {
    /** The headline's two beats: the first holds the screen on load, the second replaces it on scroll. */
    readonly lead: string
    readonly rest: string
    readonly discover: string
    readonly scroll: string
  }
  readonly mission: SectionCopy
  readonly manifesto: { readonly label: string; readonly body: string }
  readonly performance: PerformanceCopy
  readonly gettingStarted: SectionCopy
  readonly examples: {
    readonly title: string
    readonly steps: Readonly<Record<StepId, string>>
    readonly terminal: {
      readonly label: string
      readonly chapters: readonly [string, string, string, string]
    }
  }
  readonly ecosystem: {
    readonly label: string
    readonly title: string
    /** `{count}` is the number of packages in the catalog. */
    readonly exploreAll: string
    readonly categories: Readonly<Record<CategoryId, string>>
    /** One line per featured package, keyed by package name. */
    readonly summaries: Readonly<Record<string, string>>
  }
  readonly developerExperience: SectionCopy & { readonly action: string }
  readonly community: Omit<SectionCopy, "eyebrow">
  readonly contact: string
  readonly footer: FooterCopy
  readonly motion: MotionCopy
  readonly labels: CopyLabels
}
