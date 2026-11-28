import { describe, it, expect } from "vitest";
import { genomeSize, randomGenome, zeroGenome } from "../nn/genome";
import { uniformCrossover } from "./crossover";
import { mutate } from "./mutation";
import { evolveGeneration, initPopulation } from "./population";
import type { GAConfig, NetworkSpec } from "../../types";
import { mulberry32 } from "../rng";

const SPEC: NetworkSpec = { inputSize: 5, hiddenSize: 4, outputSize: 2 };
const size = genomeSize(SPEC);

const CONFIG: GAConfig = {
  populationSize: 30,
  mutationRate: 0.05,
  mutationSigma: 0.1,
  crossoverProb: 0.7,
  eliteCount: 3,
  tournamentSize: 3,
  hiddenSize: 4,
  maxSteps: 100,
  seed: 1,
};

describe("single-operator invariants", () => {
  it("crossover preserves genome length", () => {
    const rng = mulberry32(1);
    const p1 = randomGenome(SPEC, rng);
    const p2 = randomGenome(SPEC, rng);
    const child = uniformCrossover(p1, p2, 0.5, rng);
    expect(child.length).toBe(size);
  });

  it("mutation preserves genome length and usually changes values", () => {
    const rng = mulberry32(1);
    let changed = 0;
    for (let i = 0; i < 50; i++) {
      const g = zeroGenome(SPEC);
      mutate(g, 0.1, 0.5, rng);
      expect(g.length).toBe(size);
      if (Array.from(g).some((v) => v !== 0)) changed++;
    }
    expect(changed).toBeGreaterThan(0);
  });
});

describe("population evolution", () => {
  it("keeps population size and preserves the elite", () => {
    const rng = mulberry32(7);
    const population = initPopulation(CONFIG.populationSize, SPEC, 7);
    // Make one genome clearly better.
    const winnerIdx = 3;
    const fitness = population.map((_, i) => (i === winnerIdx ? 10 : 1));
    const { nextPopulation, stats } = evolveGeneration({ population, fitness }, CONFIG, rng);
    expect(nextPopulation.length).toBe(CONFIG.populationSize);
    // The elite (winner) should survive unchanged.
    const winnerGenome = population[winnerIdx];
    expect(stats.best).toBe(10);
    const kept = nextPopulation.some(
      (g) => Array.from(g).every((v, i) => v === winnerGenome[i])
    );
    expect(kept).toBe(true);
  });
});