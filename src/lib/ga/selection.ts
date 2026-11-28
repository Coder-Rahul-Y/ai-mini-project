import type { RNG } from "../rng";
import { randInt } from "../rng";

/**
 * Tournament selection: pick `k` random individuals and return the fittest one.
 * Larger k → stronger selection pressure (greedier).
 */
export function tournament(
  rng: RNG,
  population: number, // population size
  fitness: (idx: number) => number,
  k: number
): number {
  let best = randInt(rng, 0, population - 1);
  let bestFitness = fitness(best);
  for (let i = 1; i < k; i++) {
    const candidate = randInt(rng, 0, population - 1);
    const f = fitness(candidate);
    if (f > bestFitness) {
      best = candidate;
      bestFitness = f;
    }
  }
  return best;
}

/** Monotone rank-based probability curve used as an optional helper. */
export function rankWeight(rank: number, size: number): number {
  return 1 - rank / Math.max(1, size - 1);
}