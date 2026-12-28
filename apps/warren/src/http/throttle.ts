export interface ThrottleOptions {
  /** Failed attempts allowed from one address inside `windowMs`. */
  readonly maxFailures?: number
  readonly windowMs?: number
  /** How long the address is refused once it goes over. Not extended by further attempts. */
  readonly blockMs?: number
  /** Addresses tracked at once; the oldest are dropped beyond this. */
  readonly maxEntries?: number
  readonly now?: () => number
}

interface Entry {
  failures: number
  windowEnds: number
  blockedUntil: number
}

/**
 * Limits credential guessing per client address. An address that presents too many bad
 * credentials is refused for a while, before its credential is looked at, so a guess made
 * while blocked tells the caller nothing. A success never clears the count: otherwise one
 * valid token could be interleaved with guesses at another.
 *
 * State is in memory and per process. See ADR 0015 for what that does not cover.
 */
export class FailedAuthLimiter {
  readonly #entries = new Map<string, Entry>()
  readonly #max: number
  readonly #window: number
  readonly #block: number
  readonly #capacity: number
  readonly #now: () => number

  constructor(o: ThrottleOptions = {}) {
    this.#max = o.maxFailures ?? 10
    this.#window = o.windowMs ?? 60_000
    this.#block = o.blockMs ?? 300_000
    this.#capacity = o.maxEntries ?? 50_000
    this.#now = o.now ?? Date.now
  }

  /** Seconds until the address may try again; 0 when it is not blocked. */
  blockedSeconds(address: string): number {
    const e = this.#entries.get(address)
    if (e === undefined) return 0
    const left = e.blockedUntil - this.#now()
    return left > 0 ? Math.ceil(left / 1000) : 0
  }

  /** Records one bad credential from the address. */
  fail(address: string): void {
    const now = this.#now()
    let e = this.#entries.get(address)
    if (e === undefined || (e.windowEnds <= now && e.blockedUntil <= now)) {
      this.#entries.delete(address)
      if (this.#entries.size >= this.#capacity) this.#evict(now)
      e = { failures: 0, windowEnds: now + this.#window, blockedUntil: 0 }
      this.#entries.set(address, e)
    }
    e.failures++
    if (e.failures >= this.#max && e.blockedUntil <= now) e.blockedUntil = now + this.#block
  }

  get size(): number {
    return this.#entries.size
  }

  /** Drops finished entries, then the oldest, until there is room for one more. */
  #evict(now: number): void {
    for (const [k, e] of this.#entries) {
      if (e.windowEnds <= now && e.blockedUntil <= now) this.#entries.delete(k)
    }
    // Map keeps insertion order, so the first keys are the oldest.
    for (const k of this.#entries.keys()) {
      if (this.#entries.size < this.#capacity) break
      this.#entries.delete(k)
    }
  }
}

export interface RateOptions {
  /** Requests allowed from one address in each minute. */
  readonly perMinute?: number
  readonly maxEntries?: number
  readonly now?: () => number
}

export interface RateVerdict {
  readonly allowed: boolean
  /** Seconds until the next window, when refused. */
  readonly retryAfterSeconds: number
  /** True for the first refusal of a window, so the caller can log once. */
  readonly firstRefusal: boolean
}

const WINDOW_MS = 60_000

/**
 * Caps all requests from one address, authenticated or not, in fixed one-minute windows.
 * It protects the process and the database from a flood; it is not what stops credential
 * guessing (see FailedAuthLimiter). In memory and per process.
 */
export class RateLimiter {
  readonly #entries = new Map<string, { count: number; windowEnds: number }>()
  readonly #limit: number
  readonly #capacity: number
  readonly #now: () => number

  constructor(o: RateOptions = {}) {
    this.#limit = o.perMinute ?? 1200
    this.#capacity = o.maxEntries ?? 50_000
    this.#now = o.now ?? Date.now
  }

  take(address: string): RateVerdict {
    const now = this.#now()
    let e = this.#entries.get(address)
    if (e === undefined || e.windowEnds <= now) {
      this.#entries.delete(address)
      if (this.#entries.size >= this.#capacity) this.#evict(now)
      e = { count: 0, windowEnds: now + WINDOW_MS }
      this.#entries.set(address, e)
    }
    e.count++
    if (e.count <= this.#limit) return { allowed: true, retryAfterSeconds: 0, firstRefusal: false }
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((e.windowEnds - now) / 1000)),
      firstRefusal: e.count === this.#limit + 1,
    }
  }

  get size(): number {
    return this.#entries.size
  }

  #evict(now: number): void {
    for (const [k, e] of this.#entries) if (e.windowEnds <= now) this.#entries.delete(k)
    for (const k of this.#entries.keys()) {
      if (this.#entries.size < this.#capacity) break
      this.#entries.delete(k)
    }
  }
}
