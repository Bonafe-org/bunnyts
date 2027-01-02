/** Ranking by more than one measure, without deciding how much one is worth in terms of the other. */

export interface Point {
  readonly id: string
  readonly ns: number
  readonly bytes: number
}

const dominates = (a: Point, b: Point): boolean =>
  a.ns <= b.ns && a.bytes <= b.bytes && (a.ns < b.ns || a.bytes < b.bytes)

/** The points nothing else beats on both measures, fastest first. */
export function paretoFront(points: readonly Point[]): Point[] {
  return points
    .filter((point) => !points.some((other) => dominates(other, point)))
    .sort((a, b) => a.ns - b.ns || a.bytes - b.bytes || (a.id < b.id ? -1 : 1))
}
