/**
 * Stands in for `node:async_hooks` in the playground's worker.
 *
 * A browser cannot follow a store across `await`. The worker handles one request at a time, so
 * keeping the store until the callback's promise settles gives `useEnv()` the right value.
 */
export class AsyncLocalStorage<T> {
  #store: T | undefined

  getStore(): T | undefined {
    return this.#store
  }

  run<R>(store: T, callback: () => R): R {
    const previous = this.#store
    this.#store = store
    const restore = () => {
      this.#store = previous
    }
    let result: R
    try {
      result = callback()
    } catch (error) {
      restore()
      throw error
    }
    if (result instanceof Promise) {
      result.then(restore, restore)
    } else {
      restore()
    }
    return result
  }
}
