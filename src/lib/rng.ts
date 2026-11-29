/**
 * Deterministic seeded PRNG.
 *
 * Every random decision in the simulator must go through one of these
 * generators so a given seed reproduces the exact same run. This makes the
 * "deterministic given a seed" claim in the proposal testable.
 */

export type RNG = () => number;
export type CloneableRNG = RNG & { clone: () => CloneableRNG };

/**
 * mulberry32: tiny, fast, seedable 32-bit PRNG returning floats in [0, 1).
 * See https://github.com/bryc/code/blob/master/jshash/PRNGs.md#mulberry32
 * A seed of 0 is remapped so it never produces the degenerate all-zero stream.
 */
export function mulberry32(seed: number): CloneableRNG {
  return rngFromState((seed >>> 0) || 0x9e3779b9);
}

function rngFromState(initialState: number): CloneableRNG {
  let a = initialState;
  function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  next.clone = () => rngFromState(a);
  return next;
}

/** Uniform random float in [min, max). */
export function randRange(rng: RNG, min: number, max: number): number {
  return min + rng() * (max - min);
}

/** Uniform random integer in [min, max] inclusive. */
export function randInt(rng: RNG, min: number, max: number): number {
  return Math.floor(randRange(rng, min, max + 0.999999));
}

/** Box-Muller gaussian with mean 0 and the given sigma. */
export function randGaussian(rng: RNG, sigma = 1): number {
  let u = 0;
  let v = 0;
  // Guard against log(0) → -Infinity.
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  const mag = Math.sqrt(-2.0 * Math.log(u));
  return mag * Math.cos(2.0 * Math.PI * v) * sigma;
}

/** Pick a random element from an array. */
export function pick<T>(rng: RNG, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}
