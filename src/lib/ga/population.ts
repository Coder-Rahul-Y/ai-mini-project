import type { Genome, GAConfig, NetworkSpec, FitnessStats } from "../../types";
import type { RNG } from "../rng";
import { mulberry32 } from "../rng";
import { randomGenome, cloneGenome } from "../nn/genome";
import { tournament } from "./selection";
import { uniformCrossover } from "./crossover";
import { mutate } from "./mutation";

/**
 * The population-level genetic algorithm. Evaluation of individual fitness is
 * deliberately left injected (it happens in Web Workers), so this module is
 * pure and unit-testable: given fitnesses + config + seed it produces the next
 * generation and the summary statistics.
 */

export interface EvaledPopulation {
  population: Genome[];
  fitness: number[];
}

export type GenomeOrigin<Parent = number> =
  | { kind: "elite" | "copy"; first: Parent }
  | { kind: "crossover"; first: Parent; second: Parent; fromSecondParent: Uint8Array };

/** Fresh random population, deterministically seeded. */
export function initPopulation(popSize: number, spec: NetworkSpec, seed: number): Genome[] {
  const rng = mulberry32(seed);
  const pop: Genome[] = [];
  for (let i = 0; i < popSize; i++) pop.push(randomGenome(spec, rng));
  return pop;
}

export function summarizeFitness(fitness: number[]): Omit<FitnessStats, "generation"> {
  let best = -Infinity;
  let worst = Infinity;
  let sum = 0;
  for (const score of fitness) {
    best = Math.max(best, score);
    worst = Math.min(worst, score);
    sum += score;
  }
  return { best, avg: sum / fitness.length, worst };
}

/** Produce the next generation plus per-generation stats. */
export function evolveGeneration(
  evaled: EvaledPopulation,
  config: GAConfig,
  rng: RNG
): { nextPopulation: Genome[]; origins: GenomeOrigin[]; nextRng: RNG; stats: FitnessStats } {
  const { population, fitness } = evaled;
  const n = population.length;

  // Indices sorted by fitness, descending.
  const order = population.map((_, i) => i).sort((a, b) => fitness[b] - fitness[a]);

  const nextPopulation: Genome[] = [];
  const origins: GenomeOrigin[] = [];

  // Elites unchanged.
  const eliteCount = Math.min(config.eliteCount, n, config.populationSize);
  for (let i = 0; i < eliteCount; i++) {
    nextPopulation.push(cloneGenome(population[order[i]]));
    origins.push({ kind: "elite", first: order[i] });
  }

  // Fill the rest via tournament + crossover + mutation.
  const fitFor = (idx: number): number => fitness[idx];
  while (nextPopulation.length < config.populationSize) {
    const p1Idx = tournament(rng, n, fitFor, config.tournamentSize);
    const p2Idx = tournament(rng, n, fitFor, config.tournamentSize);

    let child: Genome;
    if (rng() < config.crossoverProb) {
      const fromSecondParent = new Uint8Array(population[p1Idx].length);
      child = uniformCrossover(population[p1Idx], population[p2Idx], 0.5, rng, fromSecondParent);
      origins.push({ kind: "crossover", first: p1Idx, second: p2Idx, fromSecondParent });
    } else {
      child = cloneGenome(population[p1Idx]);
      origins.push({ kind: "copy", first: p1Idx });
    }
    mutate(child, config.mutationRate, config.mutationSigma, rng);
    nextPopulation.push(child);
  }

  return { nextPopulation, origins, nextRng: rng, stats: { generation: 0, ...summarizeFitness(fitness) } };
}
