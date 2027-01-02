/** Arithmetic the engine already does ahead of time, so there is nothing to gain. */
export function daysToMs(days: number): number {
  return days * (24 * 60 * 60 * 1000);
}
