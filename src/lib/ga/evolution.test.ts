import { describe, expect, it } from "vitest";
import type { GAConfig } from "../../types";
import { terrainConfig } from "../physics/terrain";
import { getMorphology } from "../sim/morphologies";
import { EvolutionController } from "./evolution";

const config: GAConfig = {
  populationSize: 6, mutationRate: 0.05, mutationSigma: 0.1, crossoverProb: 0.7,
  eliteCount: 1, tournamentSize: 3, hiddenSize: 4, maxSteps: 30, seed: 7,
};

const makeController = () => new EvolutionController({
  config, morph: getMorphology("tipper"), terrain: terrainConfig("flat"), task: "run",
});

describe("resuming evolution with edited settings", () => {
  it("breeds from the last committed population even after discarding a scored preview", async () => {
    const controller = makeController();
    const reference = makeController();
    try {
      const first = await controller.runGeneration();
      await reference.runGeneration();
      const discarded = await controller.previewGeneration(config);

      const edited = { ...config, populationSize: 9, mutationRate: 0, crossoverProb: 0, maxSteps: 50 };
      const next = await controller.previewGeneration(edited);
      const expected = await reference.previewGeneration(edited);
      expect(next.population).toEqual(expected.population);
      expect(next.population).not.toEqual(discarded.population);
      expect(next.population).toHaveLength(9);
      expect(next.maxSteps).toBe(50);
      expect(next.population[0]).toEqual(first.bestGenome);
      expect(next.population.every((genome) =>
        first.population.some((parent) => genome.every((weight, i) => weight === parent[i]))
      )).toBe(true);

      controller.commitGeneration(next);
      const smaller = await controller.previewGeneration({ ...edited, populationSize: 4, eliteCount: 6 });
      expect(smaller.population).toHaveLength(4);
      expect(smaller.population[0]).toEqual(next.bestGenome);
    } finally {
      controller.dispose();
      reference.dispose();
    }
  });
});
