/** Every string the docs and Learn interface shows, as one dictionary per language. `{name}` marks a value filled in at render. */

import type { ConnectCopy } from "bunny-warren-panel/copy"

/** What the connection box says in one state. `text` carries `{url}`, the address asked. */
interface WarrenNote {
  readonly chip: string
  readonly title: string
  readonly text: string
}

export interface UiCopy {
  readonly header: {
    readonly skip: string
    readonly sections: string
    readonly search: string
    readonly searchLabel: string
    readonly language: string
    readonly tabs: {
      readonly docs: string
      readonly learn: string
      readonly packages: string
      readonly explorer: string
      readonly playground: string
    }
  }
  readonly nav: {
    readonly guides: string
    readonly packages: string
    readonly sectionLabel: string
    readonly filterPackages: string
    readonly allPackages: string
    /** `{query}` */
    readonly noPackage: string
    readonly resources: string
    readonly navigationLabel: string
    readonly documentation: string
    readonly close: string
    readonly docs: string
    /** Sidebar group and package category names, by their English name. */
    readonly groups: Readonly<Record<string, string>>
    /** Guide titles in the sidebar, by slug. Package pages keep their names. */
    readonly titles: Readonly<Record<string, string>>
  }
  readonly doc: {
    readonly breadcrumb: string
    readonly related: string
    readonly relatedLabel: string
    readonly pagination: string
    readonly previous: string
    readonly next: string
    readonly onThisPage: string
    readonly copyMarkdown: string
    readonly copiedMarkdown: string
    readonly audienceLabel: string
    readonly human: string
    readonly agent: string
    /** Shown on a page that has no translation yet. */
    readonly notTranslated: string
    /** Shown when the English page changed after the translation was made. */
    readonly behind: string
    readonly readEnglish: string
  }
  /** The Warren docs' connection box. The live view it opens is in English. */
  readonly warren: {
    readonly label: string
    readonly checking: WarrenNote
    readonly absent: WarrenNote
    readonly blocked: WarrenNote
    /** Above the form, when a Warren answers. */
    readonly found: { readonly chip: string; readonly text: string }
    /** Above the form, when the reader asked for it. */
    readonly manual: { readonly chip: string; readonly text: string }
    readonly checkAgain: string
    readonly otherAddress: string
    readonly howTo: string
    readonly form: ConnectCopy
  }
  readonly packagesIndex: {
    readonly metaTitle: string
    readonly description: string
    readonly eyebrow: string
    readonly heading: string
    readonly intro: string
  }
  readonly palette: {
    readonly label: string
    readonly placeholder: string
    readonly results: string
    readonly failed: string
    readonly loading: string
    /** `{query}` */
    readonly nothing: string
    readonly goTo: string
    readonly run: string
    readonly commands: string
    readonly matches: string
    readonly open: string
    readonly move: string
    readonly close: string
    readonly enter: string
    readonly kinds: {
      readonly doc: string
      readonly package: string
      readonly stage: string
      readonly lesson: string
    }
    readonly quick: {
      readonly introduction: string
      readonly quickStart: string
      readonly routing: string
      readonly allPackages: string
      readonly explorer: string
      readonly learn: string
      readonly playground: string
      readonly runCode: string
    }
  }
  readonly commands: {
    /** What each `bunny <command>` does, by command name. */
    readonly summaries: Readonly<Record<string, string>>
    readonly openDocs: string
    readonly browsePackages: string
    /** `{name}` */
    readonly openPackage: string
    readonly openExplorer: string
    readonly exploreLifecycle: string
    /** `{name}` */
    readonly explorePackage: string
    readonly openLearn: string
    /** `{title}` */
    readonly learnLesson: string
    /** `{title}` */
    readonly startTrack: string
    /** `{title}` */
    readonly playTemplate: string
    readonly openPlayground: string
  }
  readonly learn: {
    readonly title: string
    readonly description: string
    /** `{count}` and `{interactive}` */
    readonly intro: string
    readonly inBrowser: string
    readonly onMachine: string
    readonly progressLabel: string
    /** `{done}` and `{total}` */
    readonly progress: string
    readonly start: string
    readonly continue: string
    readonly allComplete: string
    readonly clearProgress: string
    readonly complete: string
    readonly breadcrumb: string
    /** `{number}` and `{total}` */
    readonly lessonOf: string
    readonly interactiveNote: string
    readonly guidedNote: string
    readonly objectives: string
    readonly readMore: string
    readonly readMoreLabel: string
    readonly lessons: string
    readonly previous: string
    readonly next: string
    readonly back: string
    readonly allLessons: string
    readonly browsePackages: string
    readonly checkpoints: string
    readonly checkpointsNote: string
    readonly lessonComplete: string
    /** `{ticked}` and `{total}` */
    readonly ticked: string
    readonly setup: {
      readonly yours: string
      /** `{setup}` */
      readonly setUpFor: string
      readonly change: string
      readonly title: string
      readonly note: string
      readonly bunQuestion: string
      readonly yes: string
      readonly noInstall: string
      readonly shellQuestion: string
      readonly shells: { readonly bash: string; readonly powershell: string }
      readonly projectQuestion: string
      readonly projectError: string
      readonly portQuestion: string
      readonly portError: string
      /** `{port}` */
      readonly portHint: string
      readonly deployQuestion: string
      readonly undecided: string
      readonly dockerOrVps: string
      readonly save: string
      readonly cancel: string
      /** `{setup}` */
      readonly writtenFor: string
      /** `{setup}` */
      readonly assume: string
      readonly setUpLessons: string
      /** `{project}` */
      readonly project: string
      /** `{port}` */
      readonly port: string
      /** `{host}` */
      readonly deployingTo: string
      /** `{host}`: the sentence before the link to that host's guide. */
      readonly deployChosenBefore: string
      /** `{host}`: the link text. */
      readonly deployGuide: string
      readonly deployChosenAfter: string
      readonly deployEach: string
    }
    readonly runner: {
      readonly exercise: string
      readonly files: string
      readonly loadingEditor: string
      readonly reset: string
      readonly showSolution: string
      readonly backToCode: string
      readonly check: string
      readonly checking: string
      /** `{count}` */
      readonly checks: string
      readonly changed: string
      /** `{passed}` and `{total}` */
      readonly pass: string
      readonly openPlayground: string
      readonly passed: string
      readonly failed: string
      /** `{count}` */
      readonly console: string
      /** `{title}` */
      readonly nextLesson: string
    }
  }
}

/** A lesson's and a track's own words, kept beside the curriculum's structure. */
export interface CurriculumCopy {
  readonly tracks: Readonly<Record<string, { readonly title: string; readonly summary: string }>>
  readonly lessons: Readonly<
    Record<
      string,
      {
        readonly title: string
        readonly summary: string
        readonly objectives: readonly string[]
        /** Labels of the lesson's guide links, in order. */
        readonly docs: readonly string[]
        readonly checkpoints?: readonly string[]
      }
    >
  >
}
