/** Final summary of one episode, produced by the episode runner. */
export interface EpisodeResult {
  steps: number;
  startX: number;
  /** Centre-of-mass rightmost x reached (metres). */
  rightmostX: number;
  /** Run scoring cutoff when a marked creature ends the episode while falling. */
  runRightmostX?: number;
  /** Centre-of-mass x at the end / collapse (metres). */
  finalX: number;
  collapsed: boolean;
  /** Last simulated step, or -1 if the episode is still in progress. */
  collapsedAt: number;
}

/** Score the farthest eligible point reached in the run. */
export function evaluateFitness(result: EpisodeResult): number {
  return Math.max(0, (result.runRightmostX ?? result.rightmostX) - result.startX);
}
