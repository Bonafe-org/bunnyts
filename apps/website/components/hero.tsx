import { CreateCommand } from "./create-command"
import { MARK_HEIGHT, MARK_WIDTH, NAME_PATH, SUFFIX_PATH } from "./hero-mark"
import { MetallicButton } from "./metallic-button"

/**
 * The wordmark, drawn on its grid and server-rendered: no font, script or GPU is
 * needed for first paint. `BUNNY` takes the foreground color and `TS` the accent.
 */
function BunnyWordmark() {
  return (
    <svg
      viewBox={`0 0 ${MARK_WIDTH} ${MARK_HEIGHT}`}
      role="img"
      aria-label="BunnyTS"
      data-hero-wordmark=""
      className="block h-full w-full"
    >
      <path d={NAME_PATH} className="fill-bone" />
      <path d={SUFFIX_PATH} className="fill-clover" />
    </svg>
  )
}

export function Hero() {
  return (
    <section className="hero-grid relative isolate flex min-h-svh flex-col items-center justify-center overflow-hidden border-b border-white/4 bg-black px-6 pt-24 pb-16">
      {/* One lockup: wordmark, headline, install command */}
      <div className="relative z-10 flex w-full max-w-4xl flex-col items-center text-center">
        <div
          data-hero-mark
          className="w-[76vw] max-w-160 sm:w-[64vw]"
          style={{ aspectRatio: `${MARK_WIDTH} / ${MARK_HEIGHT}` }}
        >
          <BunnyWordmark />
        </div>

        <h1 className="mt-16 max-w-3xl text-balance font-display text-[clamp(1.5rem,5.2vw,3.5rem)] leading-[1.06] font-medium tracking-[-0.045em] text-white sm:mt-24">
          Build high-performance APIs with code you own.
        </h1>

        <p className="mt-5 max-w-xl text-balance text-sm leading-relaxed text-zinc-400 sm:text-base">
          A Bun-native TypeScript framework. Add only the components you need, customize the source,
          and compile your API to a native binary.
        </p>

        <CreateCommand
          command="bun create bunnyts"
          location="hero"
          className="mt-8 max-w-sm sm:text-sm"
        />

        <div className="mt-3 grid w-full max-w-sm grid-cols-2 gap-2.5">
          <MetallicButton
            href="/docs"
            variant="primary"
            className="h-10 font-mono text-xs tracking-[0.03em]"
          >
            Documentation
          </MetallicButton>
          <MetallicButton
            href="/docs/packages"
            variant="secondary"
            className="h-10 font-mono text-xs tracking-[0.03em]"
          >
            Packages
          </MetallicButton>
        </div>
      </div>
    </section>
  )
}
