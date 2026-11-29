import { describe, it, expect } from "vitest";
import type { Morphology } from "../../types";
import { createSession, runEpisode } from "./episode";
import { createRunFallTracker } from "./runFall";
import { validateCreature } from "./customCreatures";
import { evaluateFitness } from "../ga/fitness";
import { networkSpec } from "../physics/sensors";
import { genomeLayout, zeroGenome, randomGenome } from "../nn/genome";
import { mulberry32 } from "../rng";

const morph: Morphology = {
  id: "custom-test-runner",
  name: "Test runner",
  nodes: [{ x: -0.15, y: 0 }, { x: 0.15, y: 0 }, { x: 0, y: 0.25 }],
  bones: [{ a: 0, b: 2 }, { a: 1, b: 2 }],
  muscles: [{ a: 0, b: 1, minScale: 0.5, maxScale: 1.5 }],
};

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

const tall: Morphology = {
  id: "custom-tall",
  name: "Tall",
  nodes: [{ x: 0, y: 0, friction: 1 }, { x: 0.6, y: 2 }],
  bones: [{ a: 0, b: 1 }],
  muscles: [{ a: 0, b: { bone: 0 }, minScale: 1, maxScale: 1 }],
};
const tallConfig = { ...config, maxSteps: 150 };
const passive = zeroGenome(networkSpec(tall, config.hiddenSize));

describe("episode determinism", () => {
  const spec = () => networkSpec(morph, config.hiddenSize);

  it("produces the same fitness for the same genome and seed", () => {
    const genome = randomGenome(spec(), mulberry32(42));
    const r1 = runEpisode(morph, genome, config);
    const r2 = runEpisode(morph, genome, config);
    expect(evaluateFitness(r1)).toBeCloseTo(evaluateFitness(r2), 6);
  });

  it("gives a near-zero score to a zero-weight sanity genome", () => {
    const genome = zeroGenome(spec());
    const result = runEpisode(morph, genome, config);
    // With neutral muscles and flat ground the creature should barely move.
    expect(result.rightmostX - result.startX).toBeLessThan(1.5);
  });

  it("samples the activations that produced the current muscle commands", () => {
    const shape = spec();
    const genome = zeroGenome(shape);
    // The final input is the cosine of the second oscillator.
    genome[shape.inputSize - 1] = 1;
    genome[genomeLayout(shape).outputWeights] = -1;
    const session = createSession(morph, genome, config);
    const initial = session.networkSnapshot();
    expect(initial.stepCount).toBe(0);
    expect(initial.inputs.at(-1)).toBe(1);
    expect(initial.hidden[0]).toBeCloseTo(Math.tanh(1));
    expect(initial.outputs[0]).toBeCloseTo(Math.tanh(-Math.tanh(1)));

    session.step();
    session.step();
    const sample = session.networkSnapshot();
    expect(sample.stepCount).toBe(2);
    expect(sample.inputs.at(-1)).toBeLessThan(1);
    expect(sample.outputs).toEqual(session.outputs);
    expect(initial.inputs.at(-1)).toBe(1);
    expect(initial.hidden[0]).not.toBe(sample.hidden[0]);
  });
});

describe("Run fall detection", () => {
  it("removes the forward distance from a passive tip when the torso is marked", () => {
    const marked = { ...tall, fallMarkers: { torsoBone: 0 } };
    expect(validateCreature(marked)).toBeNull();
    const unmarked = runEpisode(tall, passive, tallConfig);
    const detected = runEpisode(marked, passive, tallConfig);
    expect(evaluateFitness(unmarked)).toBeGreaterThan(0.7);
    expect(unmarked.collapsed).toBe(false);
    expect(detected.rightmostX - detected.startX).toBeGreaterThan(0.7);
    expect(evaluateFitness(detected)).toBeLessThan(0.1);
    expect(detected.collapsed).toBe(true);
    expect(detected.steps).toBeLessThan(tallConfig.maxSteps);
  });

  it("detects a sustained upper-body contact using the terrain contact tracker", () => {
    const session = createSession({ ...tall, fallMarkers: { upperNode: 1 } }, passive, tallConfig);
    const upper = session.creature.nodes[1];
    let firstContact: number | undefined;
    do {
      session.step();
      if (session.creature.grounded.has(upper)) firstContact ??= session.stepCount;
    } while (!session.finished);
    expect(firstContact).toBeDefined();
    expect(session.stepCount).toBe((firstContact ?? 0) + 19);
    expect(session.result.collapsed).toBe(true);
    expect(evaluateFitness(session.result)).toBeLessThan(session.result.rightmostX - session.result.startX);
  });

  it("counts sustained contact from either of multiple marked nodes", () => {
    const creature = {
      ...tall,
      nodes: [...tall.nodes, { x: 0.3, y: 1.5 }],
      bones: [...tall.bones, { a: 1, b: 2 }],
      fallMarkers: { upperNodes: [1, 2] },
    };
    const session = createSession(creature, zeroGenome(networkSpec(creature, config.hiddenSize)), tallConfig);
    const { grounded, nodes } = session.creature;
    for (const upper of nodes.slice(1)) {
      const tracker = createRunFallTracker(session.creature, 0)!;
      grounded.clear();
      grounded.add(nodes[0]);
      for (let step = 0; step < 20; step++) expect(tracker.step(0)).toBe(false);
      grounded.add(upper);
      for (let step = 0; step < 19; step++) expect(tracker.step(1)).toBe(false);
      expect(tracker.step(1)).toBe(true);
    }
  });

  it("keeps earlier progress and clears the cutoff when a brief tilt recovers", () => {
    const session = createSession({ ...tall, fallMarkers: { torsoBone: 0 } }, passive, tallConfig);
    const tracker = createRunFallTracker(session.creature, 0)!;
    const [foot, upper] = session.creature.nodes.map(({ body }) => body);
    const base = foot.getPosition();
    const upright = upper.getPosition().clone();
    const tilted = { x: base.x + 2, y: base.y };
    for (let step = 1; step <= 30; step++) expect(tracker.step(step / 10)).toBe(false);
    upper.setPosition(tilted);
    for (let step = 0; step < 10; step++) expect(tracker.step(4)).toBe(false);
    expect(tracker.rightmostBeforeFall).toBeCloseTo(0.6);
    upper.setPosition(upright);
    for (let step = 0; step < 30; step++) expect(tracker.step(5)).toBe(false);
    expect(tracker.rightmostBeforeFall).toBeUndefined();

    upper.setPosition(tilted);
    for (let step = 0; step < 19; step++) expect(tracker.step(6)).toBe(false);
    expect(tracker.step(6)).toBe(true);
    expect(tracker.rightmostBeforeFall).toBe(5);
  });
});
