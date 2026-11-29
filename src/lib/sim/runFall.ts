import type { PhysCreature } from "../physics/types";
import { DT } from "../physics/world";
import { getUpperBodyNodes } from "./customCreatures";

const CONFIRM_STEPS = Math.ceil(0.4 / DT);
const LOOKBACK_STEPS = Math.ceil(0.5 / DT);

export function createRunFallTracker(creature: PhysCreature, startX: number) {
  const { fallMarkers } = creature.morph;
  const torsoBone = fallMarkers?.torsoBone;
  const torso = torsoBone === undefined ? undefined : creature.bones[torsoBone];
  const upperNodes = getUpperBodyNodes(fallMarkers).map((index) => creature.nodes[index]);
  if (!torso && upperNodes.length === 0) return null;

  const torsoA = torso && creature.nodes[torso.a].body;
  const torsoB = torso && creature.nodes[torso.b].body;
  const up = torsoA && torsoB && torsoB.getPosition().y < torsoA.getPosition().y ? -1 : 1;
  const recentX = new Float64Array(LOOKBACK_STEPS).fill(startX);
  let cursor = 0;
  let settledRightmostX = startX;
  let suspectSteps = 0;
  let rightmostBeforeFall = startX;

  return {
    step(x: number): boolean {
      settledRightmostX = Math.max(settledRightmostX, recentX[cursor]);
      recentX[cursor] = x;
      cursor = (cursor + 1) % LOOKBACK_STEPS;

      let tilted = false;
      if (torsoA && torsoB) {
        const a = torsoA.getPosition();
        const b = torsoB.getPosition();
        // Past 45° from upright, including when the torso turns upside down.
        tilted = up * (b.y - a.y) <= Math.abs(b.x - a.x);
      }
      if (tilted || upperNodes.some((node) => creature.grounded.has(node))) {
        // Freeze the score before the first sign of falling and its lead-up.
        if (suspectSteps === 0) rightmostBeforeFall = settledRightmostX;
        suspectSteps += 1;
      } else {
        suspectSteps = 0;
      }
      return suspectSteps >= CONFIRM_STEPS;
    },
    get rightmostBeforeFall(): number | undefined {
      return suspectSteps > 0 ? rightmostBeforeFall : undefined;
    },
  };
}
