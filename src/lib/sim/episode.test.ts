import { describe, it, expect } from "vitest";
import { runEpisode } from "./episode";
import { getMorphology } from "./morphologies";
import { terrainConfig } from "../physics/terrain";
import { evaluateFitness } from "../ga/fitness";
import { networkSpec } from "../physics/sensors";
import { zeroGenome, randomGenome } from "../nn/genome";
import { mulberry32 } from "../rng";

const morph = getMorphology("walker");
const terrain = terrainConfig("flat");

const config = {
  populationSize: 10,
  mutationRate: 0.05,
  mutationSigma: 0.1,
  crossoverProb: 0.7,
  eliteCount: 1,
  tournamentSize: 3,
  hiddenSize: 4,
  maxSteps: 60,
  seed: 1,
};

describe("episode determinism", () => {
  const spec = () => networkSpec(morph, config.hiddenSize);

  it("produces the same fitness for the same genome and seed", () => {
    const genome = randomGenome(spec(), mulberry32(42));
    const r1 = runEpisode(morph, terrain, genome, config);
    const r2 = runEpisode(morph, terrain, genome, config);
    expect(evaluateFitness("run", r1)).toBeCloseTo(evaluateFitness("run", r2), 6);
  });

  it("gives a near-zero score to a zero-weight sanity genome", () => {
    const genome = zeroGenome(spec());
    const result = runEpisode(morph, terrain, genome, config);
    // With neutral muscles and flat ground the creature should barely move.
    expect(result.rightmostX - result.startX).toBeLessThan(1.5);
  });
});