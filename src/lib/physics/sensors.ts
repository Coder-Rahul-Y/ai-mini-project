import type { NetworkSpec } from "@/types";
import type { PhysCreature } from "./types";

/** Clamp to [-1, 1]. */
const clamp = (v: number): number => Math.max(-1, Math.min(1, v));

/**
 * Central-pattern-generator (CPG) style pacemaker.
 *
 * A memoryless feedforward net hits a static equilibrium: creature stops →
 * sensors freeze → output is constant → muscle length is constant → no motion.
 * Periodically oscillating inputs give a fixed-weight network a rhythm source so
 * muscles are driven cyclically and locomotion becomes self-sustaining. Evolution
 * then learns the phase/gain. Frequencies are in cycles-per-physics-step
 * (at DT = 1/50 s, 0.04 → 2 Hz, 0.025 → 1.25 Hz).
 */
export const OSCILLATOR_FREQS = [0.04, 0.025];
/** Extra input slots reserved for the oscillators (sin + cos per frequency). */
export const OSC_INPUTS = OSCILLATOR_FREQS.length * 2;

/**
 * Build the size description of the fixed feedforward input vector.
 * Order: [bone angles][muscle length ratios][ground flags][com vx, com vy][oscillators]
 */
export function networkSpec(morph: PhysCreature["morph"], hiddenSize: number): NetworkSpec {
  return {
    inputSize: morph.bones.length + morph.muscles.length + morph.nodes.length + 2 + OSC_INPUTS,
    hiddenSize,
    outputSize: morph.muscles.length,
  };
}

/**
 * Read current sensor values into a Float32Array laid out per `networkSpec`.
 * Every value is normalised to roughly [-1, 1]. `t` is the 0-based step count.
 */
export function readSensors(creature: PhysCreature, out: Float32Array, t: number): Float32Array {
  let i = 0;

  // 1. Bone angles (-π..π) mapped to [-1, 1].
  for (const bone of creature.bones) {
    const a = position(creature, bone.a);
    const b = position(creature, bone.b);
    out[i++] = clamp(Math.atan2(b.y - a.y, b.x - a.x) / Math.PI);
  }

  // 2. Muscle length ratio: (currentLength / restLength) - 1 → [-1, 1].
  for (const m of creature.muscles) {
    // Muscle joints connect at the centers of node bodies or midpoint bars.
    const a = m.joint.getBodyA().getPosition();
    const b = m.joint.getBodyB().getPosition();
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    out[i++] = clamp(len / m.restLength - 1);
  }

  // 3. Ground-contact flags per node.
  for (const node of creature.nodes) {
    out[i++] = creature.grounded.has(node) ? 1 : 0;
  }

  // 4. Centre-of-mass velocity, scaled down.
  const com = centreOfMass(creature);
  out[i++] = clamp(com.vx * 0.8);
  out[i++] = clamp(com.vy * 0.8);

  // 5. CPG oscillators (the pacemaker that makes locomotion possible).
  for (const f of OSCILLATOR_FREQS) {
    const phase = 2 * Math.PI * f * t;
    out[i++] = Math.sin(phase);
    out[i++] = Math.cos(phase);
  }

  return out;
}

/** World position of a node's body. */
function position(creature: PhysCreature, nodeIndex: number): { x: number; y: number } {
  return creature.nodes[nodeIndex].body.getPosition();
}

function centreOfMass(creature: PhysCreature): { vx: number; vy: number } {
  let vx = 0;
  let vy = 0;
  for (const node of creature.nodes) {
    const v = node.body.getLinearVelocity();
    vx += v.x;
    vy += v.y;
  }
  return { vx: vx / creature.nodes.length, vy: vy / creature.nodes.length };
}

/** Raw centre-of-mass position (metres). Useful for fitness functions. */
export function centreOfMassPos(creature: PhysCreature): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const node of creature.nodes) {
    const p = node.body.getPosition();
    x += p.x;
    y += p.y;
  }
  return { x: x / creature.nodes.length, y: y / creature.nodes.length };
}

/** Aggregate of body orientations, a cheap "uprightness" signal. */
export function averageAngle(creature: PhysCreature): number {
  let a = 0;
  for (const node of creature.nodes) a += node.body.getAngle();
  return a / creature.nodes.length;
}
