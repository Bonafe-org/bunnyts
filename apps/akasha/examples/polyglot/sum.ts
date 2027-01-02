/** The function every other file here implements again. */
export function sumSquares(values: number[]): number {
  return values.map((x) => x * x).reduce((total, x) => total + x, 0);
}
