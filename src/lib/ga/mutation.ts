import type { Genome } from "../../types";
import type { RNG } from "../rng";
import { randGaussian } from "../rng";

/**
 * Gaussian mutation: with probability `rate`, add gaussian noise (sigma =
 * `sigma`) to each weight. `rate` ~ 0.05 per weight and `sigma` ~ 0.1 are
 * sensible defaults for a neuroevolution run.
 */
export function mutate(genome: Genome, rate: number, sigma: number, rng: RNG): Genome {
  for (let i = 0; i < genome.length; i++) {
    if (rng() < rate) {
      genome[i] += randGaussian(rng, sigma);
    }
  }
  return genome;
}