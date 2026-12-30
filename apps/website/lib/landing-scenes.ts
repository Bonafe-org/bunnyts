// The images behind the landing page, one per chapter. Swap a `src` here to change what the canvas shows.

export interface LandingScene {
  readonly id: string
  readonly src: string
  readonly alt: string
  /** Where the subject sits across the image, 0 (left) to 1 (right). Narrow screens crop around it. */
  readonly focusX: number
  /** Where the subject sits down the image, 0 (top) to 1 (bottom). Wide screens crop around it. */
  readonly focusY: number
  /** How much the image is darkened so white text stays readable on it, 0 (not at all) to 1 (black). */
  readonly dim: number
}

const PORTRAIT = { src: "/landing/rabbit-portrait.jpg", focusX: 0.47, focusY: 0.36, dim: 0.2 }
const CROSSHAIR = { src: "/landing/rabbit-crosshair.jpg", focusX: 0.52, focusY: 0.5, dim: 0.3 }
const SKY = { src: "/landing/rabbits-sky.jpg", focusX: 0.5, focusY: 0.5, dim: 0.45 }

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
