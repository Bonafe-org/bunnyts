export function sumSquares(values: number[]): number {
  let total = 0;
  for (const x of values) total += x * x;
  return total;
}
