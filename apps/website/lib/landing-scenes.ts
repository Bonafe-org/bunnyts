// The images behind the landing page, one per chapter. Swap a `src` here to change what the canvas shows.

export interface LandingScene {
  readonly id: string
  readonly src: string
  readonly alt: string
}

/** Placeholders until the brand photography arrives; any image format the browser can decode works. */
export const LANDING_SCENES = [
  { id: "hero", src: "/landing/scene-01.svg", alt: "" },
  { id: "manifesto", src: "/landing/scene-02.svg", alt: "" },
  { id: "performance", src: "/landing/scene-03.svg", alt: "" },
  { id: "build", src: "/landing/scene-04.svg", alt: "" },
  { id: "ecosystem", src: "/landing/scene-05.svg", alt: "" },
] as const satisfies readonly LandingScene[]

export type SceneId = (typeof LANDING_SCENES)[number]["id"]

export function sceneIndex(id: SceneId): number {
  return LANDING_SCENES.findIndex((scene) => scene.id === id)
}
