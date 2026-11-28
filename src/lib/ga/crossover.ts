import type { Genome } from "../../types";
import type { RNG } from "../rng";

/**
 * Uniform crossover: for each gene independently, take it from parent A with
 * probability `prob` and from parent B otherwise. `prob` close to 1 means the
 * child mostly inherits parent A's genes.
 */
export function uniformCrossover(p1: Genome, p2: Genome, prob: number, rng: RNG): Genome {
  const child = new Float32Array(p1.length);
  for (let i = 0; i < p1.length; i++) {
    child[i] = rng() < prob ? p1[i] : p2[i];
  }
  return child;
}