/**
 * Chooses which combinations of rewrites to try. It knows nothing about code: a combination is a
 * list with one number for each place, 0 for leaving it alone and n for its nth form.
 */
import { seededRandom, shuffled } from "../bench/statistics.ts"
import type { SearchStrategy } from "../contracts/index.ts"
import { paretoFront } from "./pareto.ts"

export type Genome = readonly number[]
export const genomeKey = (genome: Genome): string => genome.join(".")

export interface Score {
  readonly ns: number
  readonly bytes: number
}

export interface SearchOptions {
  /** How many forms each place has. */
  readonly forms: readonly number[]
  readonly strategy: SearchStrategy
  readonly seed: number
  readonly maxCandidates: number
  /** Asked before every generation. */
  readonly outOfTime: () => boolean
  /**
   * Scores the combinations that can be used. One that is missing from the answer was refuted or
   * could not be built, and nothing is derived from it.
   */
  readonly evaluate: (genomes: readonly Genome[], generation: number) => Promise<Map<string, Score>>
}

export interface SearchResult {
  readonly generations: readonly {
    readonly genomes: readonly Genome[]
    readonly front: readonly string[]
  }[]
  readonly stoppedBecause: "exhausted" | "candidate-budget" | "time-budget" | "converged"
}

const GENERATION_SIZE = 8
/** Generations without a better candidate before the search stops. */
const PATIENCE = 2

export function spaceSize(forms: readonly number[]): number {
  return forms.reduce((size, count) => size * (count + 1), 1)
}

/** Every combination but the original, those with the fewest rewrites first. */
function everyGenome(forms: readonly number[]): Genome[] {
  let all: number[][] = [[]]
  for (const count of forms) {
    all = all.flatMap((head) => Array.from({ length: count + 1 }, (_, form) => [...head, form]))
  }
  const rewrites = (genome: Genome): number => genome.filter((form) => form > 0).length
  return all.filter((g) => rewrites(g) > 0).sort((a, b) => rewrites(a) - rewrites(b))
}

const singles = (forms: readonly number[]): Genome[] =>
  forms.flatMap((count, place) =>
    Array.from({ length: count }, (_, form) => forms.map((_f, i) => (i === place ? form + 1 : 0))),
  )

export async function search(options: SearchOptions): Promise<SearchResult> {
  const { forms, strategy, maxCandidates, evaluate, outOfTime } = options
  const random = seededRandom(options.seed)
  const below = (n: number): number => Math.floor(random() * n)
  const tried = new Set<string>([genomeKey(forms.map(() => 0))])
  const scores = new Map<string, Score>()
  const genomes = new Map<string, Genome>()
  const generations: { genomes: readonly Genome[]; front: readonly string[] }[] = []
  let left = maxCandidates

  const run = async (batch: readonly Genome[]): Promise<readonly string[]> => {
    for (const genome of batch) {
      tried.add(genomeKey(genome))
      genomes.set(genomeKey(genome), genome)
    }
    left -= batch.length
    for (const [key, score] of await evaluate(batch, generations.length)) scores.set(key, score)
    const front = paretoFront([...scores].map(([id, score]) => ({ id, ...score }))).map((p) => p.id)
    generations.push({ genomes: batch, front })
    return front
  }
  const finish = (stoppedBecause: SearchResult["stoppedBecause"]): SearchResult => ({
    generations,
    stoppedBecause,
  })
  if (forms.length === 0) return finish("exhausted")

  if (strategy !== "evolve") {
    const size = spaceSize(forms)
    // Random sampling draws without replacement, from all combinations while those can be listed.
    const queue: Genome[] = []
    if (strategy === "exhaustive") queue.push(...everyGenome(forms).slice(0, maxCandidates))
    else if (size <= 10_000) {
      queue.push(...shuffled(everyGenome(forms), random).slice(0, maxCandidates))
    } else {
      const drawn = new Set(tried)
      for (let i = 0; i < maxCandidates * 20 && queue.length < maxCandidates; i++) {
        const genome = forms.map((count) => below(count + 1))
        if (drawn.has(genomeKey(genome))) continue
        drawn.add(genomeKey(genome))
        queue.push(genome)
      }
    }
    for (let i = 0; i < queue.length; i += GENERATION_SIZE) {
      if (outOfTime()) return finish("time-budget")
      await run(queue.slice(i, i + GENERATION_SIZE))
    }
    return finish(queue.length >= size - 1 ? "exhausted" : "candidate-budget")
  }

  // Start with each rewrite on its own, which also shows the ones that cannot be used.
  const first = singles(forms).slice(0, left)
  let front = await run(first)
  const usable = forms.map((count, place) => {
    const form = (n: number): string => genomeKey(forms.map((_f, i) => (i === place ? n : 0)))
    return Array.from({ length: count }, (_, i) => i + 1).filter(
      (n) => !tried.has(form(n)) || scores.has(form(n)),
    )
  })
  let quiet = 0
  while (quiet < PATIENCE) {
    if (left <= 0) return finish("candidate-budget")
    if (outOfTime()) return finish("time-budget")
    const parents = front.map((key) => genomes.get(key)!)
    if (parents.length === 0) return finish("converged")
    const batch: Genome[] = []
    const drawn = new Set(tried)
    for (
      let i = 0;
      i < GENERATION_SIZE * 20 && batch.length < Math.min(GENERATION_SIZE, left);
      i++
    ) {
      const a = parents[below(parents.length)]!
      // The other parent may be any usable candidate, so that the search can leave the front.
      const pool = [...scores.keys()]
      const b = genomes.get(pool[below(pool.length)]!)!
      const child = a.map((form, place) => (form === 0 ? b[place]! : form))
      if (random() < 0.5) {
        const place = below(forms.length)
        const choices = [0, ...usable[place]!]
        child[place] = choices[below(choices.length)]!
      }
      if (drawn.has(genomeKey(child))) continue
      drawn.add(genomeKey(child))
      batch.push(child)
    }
    if (batch.length === 0) return finish("converged")
    const next = await run(batch)
    quiet = next.join() === front.join() ? quiet + 1 : 0
    front = next
  }
  return finish("converged")
}
