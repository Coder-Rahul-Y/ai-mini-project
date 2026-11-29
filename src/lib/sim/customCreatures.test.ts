import { describe, expect, it, vi } from "vitest";
import type { Morphology } from "../../types";
import { randomGenome, zeroGenome } from "../nn/genome";
import { networkSpec } from "../physics/sensors";
import { terrainConfig } from "../physics/terrain";
import { mulberry32 } from "../rng";
import { DEFAULT_CONFIG } from "../../store/useSimStore";
import { CREATURE_STORAGE_KEY, readSavedCreatures, removeCreaturePart, validateCreature, writeSavedCreatures } from "./customCreatures";
import { createSession, runEpisode } from "./episode";

const creature: Morphology = {
  id: "custom-springtail",
  name: "Springtail",
  nodes: [{ x: 0, y: 0, friction: 0.9 }, { x: 0.45, y: 0, friction: 0.2 }, { x: 0.15, y: 0.3 }],
  bones: [{ a: 0, b: 2 }],
  muscles: [{ a: 2, b: 1 }],
};

describe("custom creatures", () => {
  it("rejects designs with no actuator, disconnected nodes, invalid indices, or duplicate links", () => {
    expect(validateCreature({ ...creature, muscles: [] })).toMatch(/muscle/);
    expect(validateCreature({ ...creature, bones: [] })).toMatch(/same body/);
    expect(validateCreature({ ...creature, muscles: [{ a: 2, b: 3 }] })).toMatch(/two different anchors/);
    expect(validateCreature({ ...creature, bones: [{ a: 1, b: 2 }] })).toMatch(/one connection per pair/);
    expect(validateCreature({ ...creature, nodes: [creature.nodes[0], ...creature.nodes] })).toMatch(/farther apart/);
  });

  it("validates midpoint anchors and reindexes them when a bone is erased", () => {
    const withMidpoints: Morphology = {
      ...creature,
      nodes: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0.5 }, { x: 1, y: 0.5 }],
      bones: [{ a: 0, b: 1 }, { a: 2, b: 3 }],
      muscles: [{ a: { bone: 0 }, b: { bone: 1 } }, { a: 1, b: { bone: 1 } }, { a: 0, b: 1 }],
    };
    const valid = { ...withMidpoints, muscles: withMidpoints.muscles.slice(0, 2) };
    expect(validateCreature(valid)).toBeNull();
    expect(validateCreature({ ...valid, muscles: [{ a: { bone: 2 }, b: 0 }] })).toMatch(/different anchors/);
    expect(validateCreature(withMidpoints)).toMatch(/one connection per pair/);
    expect(removeCreaturePart(valid, { bone: 0 }).muscles).toEqual([{ a: 1, b: { bone: 0 } }]);
    expect(removeCreaturePart(valid, 0).muscles).toEqual([{ a: 0, b: { bone: 0 } }]);
  });

  it("validates and reindexes fall markers when nodes or bones are erased", () => {
    const marked: Morphology = {
      ...creature,
      nodes: [...creature.nodes, { x: 0.1, y: 0.8 }],
      bones: [...creature.bones, { a: 2, b: 3 }],
      fallMarkers: { torsoBone: 1, upperNodes: [2, 3] },
    };
    expect(validateCreature(marked)).toBeNull();
    expect(validateCreature({ ...marked, fallMarkers: { torsoBone: 2 } })).toMatch(/existing torso/);
    expect(validateCreature({ ...marked, fallMarkers: { upperNode: -1 } })).toMatch(/existing upper-body/);
    expect(validateCreature({ ...marked, fallMarkers: { upperNodes: [2, 4] } })).toMatch(/existing nodes/);
    expect(validateCreature({ ...marked, fallMarkers: { upperNodes: [2, 2] } })).toMatch(/different existing nodes/);
    const horizontal = { ...marked, nodes: [...creature.nodes, { x: 0.9, y: 0.3 }] };
    expect(validateCreature(horizontal)).toMatch(/more vertical than horizontal/);
    expect(removeCreaturePart(marked, 0).fallMarkers).toEqual({ torsoBone: 0, upperNodes: [1, 2] });
    expect(removeCreaturePart(marked, { bone: 1 }).fallMarkers?.torsoBone).toBeUndefined();
    const withoutTop = removeCreaturePart(marked, 3);
    expect(withoutTop.fallMarkers?.upperNodes).toEqual([2]);
    expect(removeCreaturePart(withoutTop, 2).fallMarkers).toBeUndefined();
  });

  it("locks node rotation and transmits motion through a midpoint muscle", () => {
    const customBody: Morphology = {
      ...creature,
      nodes: [{ x: -0.5, y: 0 }, { x: 0.5, y: 0 }, { x: 0, y: 0.7 }],
      bones: [{ a: 0, b: 1 }],
      muscles: [{ a: { bone: 0 }, b: 2, minScale: 0.5, maxScale: 1 }],
    };
    const config = { ...DEFAULT_CONFIG, maxSteps: 60 };
    const spec = networkSpec(customBody, config.hiddenSize);
    const genome = zeroGenome(spec);
    const session = createSession(customBody, terrainConfig("flat"), genome, config);
    const [bone] = session.creature.bones;
    const [muscle] = session.creature.muscles;
    expect(muscle.joint.getBodyA()).toBe(bone.anchorBody);
    expect(muscle.restLength).toBeCloseTo(0.7);
    for (const { body } of session.creature.nodes) body.setLinearVelocity({ x: 1, y: 0 });
    while (!session.step()) {
      for (const { body } of session.creature.nodes) {
        expect(body.getAngle()).toBe(0);
        expect(body.getAngularVelocity()).toBe(0);
      }
    }
    const start = session.creature.nodes[0].body.getPosition();
    const end = session.creature.nodes[1].body.getPosition();
    const center = muscle.joint.getAnchorA();
    const upper = muscle.joint.getAnchorB();
    expect(center.x).toBeCloseTo((start.x + end.x) / 2, 2);
    expect(center.y).toBeCloseTo((start.y + end.y) / 2, 2);
    expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeCloseTo(1, 2);
    expect(Math.hypot(center.x - upper.x, center.y - upper.y)).toBeLessThan(muscle.restLength);
    expect(session.result.rightmostX).toBeGreaterThan(session.result.startX);
  });

  it("round-trips a custom body through storage and runs it in the physics simulator", () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    } });
    try {
      const marked = { ...creature, id: "custom-marked", fallMarkers: { torsoBone: 0, upperNodes: [1, 2] } };
      const legacy = { ...creature, id: "custom-legacy", fallMarkers: { upperNode: 2 } };
      writeSavedCreatures([creature, marked, legacy]);
      expect(storage.has(CREATURE_STORAGE_KEY)).toBe(true);
      expect(readSavedCreatures()).toEqual([creature, marked, legacy]);
      const [savedCreature] = readSavedCreatures();
      const config = { ...DEFAULT_CONFIG, maxSteps: 50 };
      const genome = randomGenome(networkSpec(savedCreature, config.hiddenSize), mulberry32(1));
      const result = runEpisode(savedCreature, terrainConfig("flat"), genome, config);
      expect(result.steps).toBe(50);
      expect(Number.isFinite(result.finalX)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
