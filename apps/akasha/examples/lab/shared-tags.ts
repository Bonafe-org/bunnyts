/** Searches one array again for each element of the other. */
export function sharedTags(mine: string[], theirs: string[]): string[] {
  return mine.filter((tag) => theirs.includes(tag));
}
