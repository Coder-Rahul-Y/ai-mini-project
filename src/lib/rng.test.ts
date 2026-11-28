import { describe, it, expect } from "vitest";
import { mulberry32, randGaussian, randInt, randRange } from "./rng";

describe("mulberry32", () => {
  it("is deterministic for a given seed", () => {
    const a = mulberry32(1234);
    const b = mulberry32(1234);
    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it("produces values in [0,1)", () => {
    const r = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("differs across distinct seeds", () => {
    const a = mulberry32(1)().toFixed(6);
    const b = mulberry32(2)().toFixed(6);
    expect(a).not.toBe(b);
  });
});

describe("helper samplers", () => {
  it("stays in range", () => {
    const r = mulberry32(99);
    for (let i = 0; i < 500; i++) {
      expect(randRange(r, -2, 3)).toBeGreaterThanOrEqual(-2);
      expect(randRange(r, -2, 3)).toBeLessThan(3);
      const ri = randInt(r, 5, 9);
      expect(ri).toBeGreaterThanOrEqual(5);
      expect(ri).toBeLessThanOrEqual(9);
      expect(Number.isInteger(ri)).toBe(true);
      expect(Number.isFinite(randGaussian(r, 1))).toBe(true);
    }
  });
});