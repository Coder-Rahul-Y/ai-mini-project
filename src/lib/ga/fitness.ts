import type { Task } from "../../types";

/** Final summary of one episode, produced by the episode runner. */
export interface EpisodeResult {
  steps: number;
  maxSteps: number;
  startX: number;
  startY: number;
  /** Centre-of-mass rightmost x reached (metres). */
  rightmostX: number;
  /** Centre-of-mass x at the end / collapse (metres). */
  finalX: number;
  /** Centre-of-mass max rise above the spawn height (metres). */
  maxRiseY: number;
  collapsed: boolean;
  collapsedAt: number;
  /* Same values as `maxSteps` when the episode ran to the end. */
}

/**
 * Map an episode result to a scalar fitness for the target task.
 * These are the objective functions the GA maximises.
 */
export function evaluateFitness(task: Task, r: EpisodeResult): number {
  switch (task) {
    case "run": {
      // Reward distance progressed. Using the rightmost reach rather than final
      // x means tumbling forward still scores, which is fine for the first
      // experiments; a survival penalty option is described in the proposal.
      const distance = Math.max(0, r.rightmostX - r.startX);
      return distance;
    }
    case "jump": {
      // Reward how high the centre of mass rises above its spawn.
      return Math.max(0, r.maxRiseY) * 10;
    }
    case "survive": {
      // Reward surviving for the whole episode, with a mild nudge toward
      // forward motion so creatures don't just stand still.
      const survived = Math.min(1, r.steps / r.maxSteps);
      const advance = Math.max(0, r.finalX - r.startX);
      return survived * 100 + advance * 0.5;
    }
    default:
      return 0;
  }
}