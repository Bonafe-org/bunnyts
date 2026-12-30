/** Loads items a few at a time, ahead of the one being consumed, and yields them in order. */

/**
 * How many files a workload has open at once. Opening files one after another is most of
 * what hashing or searching a repository costs; past a few at a time the gain flattens.
 */
export const FILES_AT_ONCE = 16

/**
 * Yields `load(item)` for every item, in the order of `items`, keeping up to `limit`
 * loads running ahead of the consumer.
 *
 * - A load that fails is thrown when its turn comes, not before: what the consumer sees
 *   is what loading one item at a time would have shown it.
 * - When the consumer stops early, no further load starts, and the generator returns
 *   only after the loads already running have settled. Nothing reads a file after the
 *   request that asked for it has been answered.
 */
export async function* loadAhead<Item, Loaded>(
  items: readonly Item[],
  limit: number,
  load: (item: Item, index: number) => Promise<Loaded>,
): AsyncGenerator<Loaded, void, void> {
  const running: Promise<Loaded>[] = []
  let next = 0
  try {
    while (next < items.length || running.length > 0) {
      while (running.length < limit && next < items.length) {
        const started = load(items[next]!, next)
        next++
        // Observed here so a failure the consumer never reaches is not an unhandled one.
        started.catch(() => {})
        running.push(started)
      }
      yield await running.shift()!
    }
  } finally {
    await Promise.allSettled(running)
  }
}
