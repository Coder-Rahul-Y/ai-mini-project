import { describe, it, expect } from "vitest";
import { forward, outputToLength } from "./network";
import { genomeBits, genomeSize, randomGenome, zeroGenome } from "./genome";
import type { NetworkSpec } from "../../types";
import { mulberry32 } from "../rng";

const SPEC: NetworkSpec = { inputSize: 8, hiddenSize: 6, outputSize: 3 };

describe("genome layout", () => {
  it("has the expected weight count", () => {
    // input->hidden (8*6) + hidden bias (6) + hidden->out (6*3) + out bias (3)
    expect(genomeSize(SPEC)).toBe(8 * 6 + 6 + 6 * 3 + 3);
  });

  it("randomGenome length matches genomeSize", () => {
    const rng = mulberry32(5);
    expect(randomGenome(SPEC, rng).length).toBe(genomeSize(SPEC));
  });

  it("views the exact Float32 bits at the genome's byte offset", () => {
    const genome = new Float32Array([7, 1, -0, 0, -2]).subarray(1);
    expect(Array.from(genomeBits(genome))).toEqual([0x3F800000, 0x80000000, 0x00000000, 0xC0000000]);
  });
});

describe("forward pass", () => {
  it("stays within [-1, 1] (tanh activation)", () => {
    const rng = mulberry32(5);
    const weights = randomGenome(SPEC, rng);
    for (let trial = 0; trial < 200; trial++) {
      const inputs = Array.from({ length: SPEC.inputSize }, () => Math.random() * 4 - 2);
      const out = forward(inputs, weights, SPEC);
      expect(out.length).toBe(SPEC.outputSize);
      for (const o of out) {
        expect(o).toBeGreaterThanOrEqual(-1);
        expect(o).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("outputToLength", () => {
  it("maps -1, 0, +1 to min, midpoint, max", () => {
    const rest = 1;
    const min = 0.5;
    const max = 1.5;
    expect(outputToLength(-1, rest, min, max)).toBeCloseTo(0.5);
    expect(outputToLength(0, rest, min, max)).toBeCloseTo(1.0);
    expect(outputToLength(1, rest, min, max)).toBeCloseTo(1.5);
  });
});

describe("zeroGenome", () => {
  it("creates a zero array of correct size", () => {
    const z = zeroGenome(SPEC);
    expect(z.length).toBe(genomeSize(SPEC));
    expect(Array.from(z).every((v) => v === 0)).toBe(true);
  });
});
