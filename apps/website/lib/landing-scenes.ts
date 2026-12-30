// The images behind the landing page, one per chapter. Swap a `src` here to change what the canvas shows.

import { getImageProps } from "next/image"

export interface LandingScene {
  readonly id: string
  readonly src: string
  /** The file's own size in pixels. */
  readonly width: number
  readonly height: number
  readonly alt: string
  /** Where the subject sits across the image, 0 (left) to 1 (right). Narrow screens crop around it. */
  readonly focusX: number
  /** Where the subject sits down the image, 0 (top) to 1 (bottom). Wide screens crop around it. */
  readonly focusY: number
  /** How much the image is darkened so white text stays readable on it, 0 (not at all) to 1 (black). */
  readonly dim: number
}

const PORTRAIT = {
  src: "/landing/rabbit-portrait.jpg",
  width: 1254,
  height: 1254,
  focusX: 0.47,
  focusY: 0.36,
  dim: 0.2,
}
const CROSSHAIR = {
  src: "/landing/rabbit-crosshair.jpg",
  width: 500,
  height: 333,
  focusX: 0.52,
  focusY: 0.5,
  dim: 0.3,
}
const SKY = {
  src: "/landing/rabbits-sky.jpg",
  width: 736,
  height: 1313,
  focusX: 0.5,
  focusY: 0.5,
  dim: 0.45,
}

/** Any image format the browser can decode works. Every image covers the whole screen. */
export const LANDING_SCENES = [
  { id: "hero", alt: "", ...PORTRAIT },
  { id: "manifesto", alt: "", ...CROSSHAIR },
  { id: "performance", alt: "", ...SKY },
  { id: "build", alt: "", ...CROSSHAIR },
  { id: "ecosystem", alt: "", ...PORTRAIT },
] as const satisfies readonly LandingScene[]

export type SceneId = (typeof LANDING_SCENES)[number]["id"]

export function sceneIndex(id: SceneId): number {
  return LANDING_SCENES.findIndex((scene) => scene.id === id)
}

/** Every image covers the screen, so the browser picks a file by the width of the viewport. */
export const SCENE_SIZES = "100vw"

/**
 * The scene's image as Next.js serves it: resized to the widths screens come in and re-encoded
 * in a modern format. `srcSet` lists one address per width.
 */
export function sceneImage(scene: Pick<LandingScene, "src" | "width" | "height">) {
  const { props } = getImageProps({
    src: scene.src,
    width: scene.width,
    height: scene.height,
    sizes: SCENE_SIZES,
    alt: "",
  })
  return { src: props.src, srcSet: props.srcSet ?? "" }
}

/**
 * The address a browser would pick from `srcSet` for a screen `pixels` wide: the narrowest
 * file that is wide enough, or the widest there is. Matching the browser's choice means the
 * canvas reuses the file the page preloaded.
 */
export function pickFromSrcSet(srcSet: string, pixels: number, fallback: string): string {
  const candidates = srcSet
    .split(", ")
    .map((entry) => {
      const [address = "", descriptor = ""] = entry.trim().split(" ")
      return { address, width: Number.parseInt(descriptor, 10) }
    })
    .filter(({ address, width }) => address !== "" && Number.isFinite(width))
    .sort((a, b) => a.width - b.width)
  const chosen = candidates.find(({ width }) => width >= pixels) ?? candidates.at(-1)
  return chosen?.address ?? fallback
}
