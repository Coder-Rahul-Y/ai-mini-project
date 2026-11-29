import { describe, expect, it, vi } from "vitest";
import type { GAConfig, Morphology } from "../../types";
import { EvolutionController } from "./evolution";

const config: GAConfig = {
  populationSize: 6, mutationRate: 0.05, mutationSigma: 0.1, crossoverProb: 0.7,
  eliteCount: 1, tournamentSize: 3, hiddenSize: 4, maxSteps: 30, seed: 7,
};

const morph: Morphology = {
  id: "custom-test-creature",
  name: "Test creature",
  nodes: [{ x: -0.3, y: 0, friction: 0.95 }, { x: 0.3, y: 0, friction: 0.15 }, { x: 0, y: 0.28 }],
  bones: [{ a: 0, b: 2 }],
  muscles: [{ a: 2, b: 1 }],
};

const makeController = () => new EvolutionController({ config, morph });

describe("resuming evolution with edited settings", () => {
  it("breeds from the last committed population even after discarding a scored preview", async () => {
    const controller = makeController();
    const reference = makeController();
    try {
      const first = await controller.runGeneration();
      expect(first.bestLineage.origin).toBeUndefined();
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
      expect(Array.from(next.bestLineage.genome)).toEqual(next.bestGenome);
      const parent = next.bestLineage.origin;
      expect(parent?.kind).toMatch(/elite|copy/);
      expect(Array.from(parent!.first.genome)).toEqual(first.population[parent!.first.index]);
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

describe("crossover history", () => {
  it("keeps a real crossover through elite copies, mutations, and same-parent crossover", async () => {
    const controller = makeController();
    vi.spyOn(controller, "evaluateOne").mockReturnValue(0);
    try {
      const first = await controller.runGeneration();
      expect(first.lastCrossovers.every((crossover) => crossover === undefined)).toBe(true);

      const breeding = { ...config, populationSize: 16, eliteCount: 0, crossoverProb: 1 };
      const second = await controller.previewGeneration(breeding);
      const crossed = second.lastCrossovers.find((crossover) => crossover !== undefined);
      if (!crossed) throw new Error("Expected a crossover between distinct parents");
      expect(crossed.generation).toBe(2);
      expect(crossed.genome).toEqual(second.evaluated.population[crossed.index]);
      expect(crossed.first.index).not.toBe(crossed.second.index);
      second.evaluated.fitness[crossed.index] = 1;
      controller.commitGeneration(second);

      const discarded = await controller.previewGeneration(breeding);
      expect(discarded.lastCrossovers.some((crossover) => crossover?.generation === 3)).toBe(true);

      const elite = await controller.previewGeneration({ ...config, populationSize: 1, eliteCount: 1 });
      expect(elite.generation).toBe(3);
      expect(elite.bestLineage.origin?.kind).toBe("elite");
      expect(elite.bestLineage.lastCrossover).toBe(crossed);
      expect(elite.bestLineage.genome).toEqual(crossed.genome);
      controller.commitGeneration(elite);

      const copy = await controller.previewGeneration({
        ...config, populationSize: 1, eliteCount: 0, crossoverProb: 0, mutationRate: 1,
      });
      expect(copy.bestLineage.origin?.kind).toBe("copy");
      expect(copy.bestLineage.lastCrossover).toBe(crossed);
      expect(copy.bestLineage.genome).not.toEqual(crossed.genome);
      controller.commitGeneration(copy);

      const sameParent = await controller.previewGeneration({
        ...config, populationSize: 1, eliteCount: 0, crossoverProb: 1,
      });
      expect(sameParent.bestLineage.origin?.kind).toBe("crossover");
      expect(sameParent.bestLineage.lastCrossover).toBe(crossed);
    } finally {
      controller.dispose();
    }
  });
});
