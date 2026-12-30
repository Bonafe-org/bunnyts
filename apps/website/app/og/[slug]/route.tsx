import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { ImageResponse } from "next/og"
import {
  BRAND,
  ICON_EYE_PATH,
  ICON_PATH,
  ICON_SIZE,
  MARK_HEIGHT,
  MARK_WIDTH,
  NAME_PATH,
  SUFFIX_PATH,
} from "@/components/hero-mark"
import { INTEGRATION_WORDMARKS } from "@/lib/integration-wordmarks"
import { getOfficialIntegration, OFFICIAL_INTEGRATIONS } from "@/lib/integrations"
import { HOME_HEADLINE, HOME_OG_SLUG } from "@/lib/site"

export const dynamic = "force-static"
export const dynamicParams = false

const WIDTH = 1200
const HEIGHT = 630
const MARGIN = 56
/** The card sits on the same square grid the wordmark is drawn on. */
const GRID = 42

const FONTS_DIR = join(process.cwd(), "assets", "og-fonts")

const fontsPromise = readFile(join(FONTS_DIR, "jetbrains-mono-regular.ttf")).then((monoRegular) => [
  { name: "JetBrains Mono", data: monoRegular, weight: 400 as const, style: "normal" as const },
])

/** Parse `minX minY width height` from an SVG viewBox and scale optically for the OG card. */
function sizeWordmark(viewBox: string, opticalHeight: number): { width: number; height: number } {
  const parts = viewBox.trim().split(/\s+/).map(Number)
  const vbW = parts[2] || 100
  const vbH = parts[3] || 24
  const aspect = vbW / vbH
  let height = Math.round(opticalHeight * 3.4)
  let width = Math.round(height * aspect)
  const maxWidth = 520
  if (width > maxWidth) {
    width = maxWidth
    height = Math.round(maxWidth / aspect)
  }
  return { width, height }
}

function gridLines(): string {
  const parts: string[] = []
  for (let x = GRID; x < WIDTH; x += GRID) parts.push(`M${x} 0V${HEIGHT}`)
  for (let y = GRID; y < HEIGHT; y += GRID) parts.push(`M0 ${y}H${WIDTH}`)
  return parts.join("")
}

const GRID_PATH = gridLines()

function Wordmark({ width }: { readonly width: number }) {
  return (
    <svg
      width={width}
      height={Math.round((width * MARK_HEIGHT) / MARK_WIDTH)}
      viewBox={`0 0 ${MARK_WIDTH} ${MARK_HEIGHT}`}
    >
      <path d={NAME_PATH} fill={BRAND.white} />
      <path d={SUFFIX_PATH} fill={BRAND.blood} />
    </svg>
  )
}

export function generateStaticParams() {
  return [{ slug: HOME_OG_SLUG }, ...OFFICIAL_INTEGRATIONS.map(({ slug }) => ({ slug }))]
}

export async function GET(
  _req: Request,
  context: { readonly params: Promise<{ readonly slug: string }> },
) {
  const { slug } = await context.params
  const integration = slug === HOME_OG_SLUG ? undefined : getOfficialIntegration(slug)
  if (slug !== HOME_OG_SLUG && !integration) {
    return new Response("Not found", { status: 404 })
  }

  const fonts = await fontsPromise
  const wordmark = integration ? INTEGRATION_WORDMARKS[integration.slug] : undefined
  const partnerSize = wordmark ? sizeWordmark(wordmark.viewBox, wordmark.height) : null

  return new ImageResponse(
    <div
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        width: WIDTH,
        height: HEIGHT,
        backgroundColor: BRAND.ink,
        color: BRAND.white,
        overflow: "hidden",
        fontFamily: "JetBrains Mono",
      }}
    >
      <svg
        width={WIDTH}
        height={HEIGHT}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        fill="none"
        style={{ position: "absolute", inset: 0 }}
      >
        <path d={GRID_PATH} stroke={BRAND.white} strokeOpacity="0.045" strokeWidth="1" />
      </svg>

      {/* The mark, top left */}
      <svg
        width="44"
        height="44"
        viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`}
        style={{ position: "absolute", top: MARGIN - 8, left: MARGIN }}
      >
        <path d={ICON_PATH} fill={BRAND.white} />
        <path d={ICON_EYE_PATH} fill={BRAND.blood} />
      </svg>

      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Wordmark width={integration ? 460 : 720} />

        {integration ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              style={{ marginTop: 34, marginBottom: 34 }}
            >
              <path
                d="M5 5L19 19M19 5L5 19"
                stroke={BRAND.blood}
                strokeWidth="2.2"
                strokeLinecap="square"
              />
            </svg>
            {wordmark && partnerSize ? (
              <svg
                width={partnerSize.width}
                height={partnerSize.height}
                viewBox={wordmark.viewBox}
                fill={BRAND.white}
              >
                {wordmark.paths.map((p, idx) => (
                  <path key={idx} d={p.d} fillRule={p.fillRule} />
                ))}
              </svg>
            ) : (
              <svg width="80" height="80" viewBox={integration.viewBox} fill={BRAND.white}>
                <path d={integration.path} />
              </svg>
            )}
          </div>
        ) : (
          <div
            style={{
              marginTop: 44,
              fontSize: 30,
              letterSpacing: "-0.01em",
              color: BRAND.white,
            }}
          >
            {`${HOME_HEADLINE}.`}
          </div>
        )}
      </div>

      <div
        style={{
          position: "absolute",
          bottom: 48,
          left: MARGIN,
          right: MARGIN,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 18,
          fontWeight: 400,
        }}
      >
        <span style={{ color: "#a8a39a" }}>
          {integration ? `bunny add ${integration.slug}` : "bun create bunnyts"}
        </span>
        <span style={{ color: "#77726a", letterSpacing: "0.04em" }}>bunnyts.bonafe.org</span>
      </div>
    </div>,
    {
      width: WIDTH,
      height: HEIGHT,
      fonts,
    },
  )
}
