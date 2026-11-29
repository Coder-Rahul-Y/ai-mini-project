/// <reference lib="webworker" />
import type { GAConfig, Genome, Morphology, Task, TerrainConfig, NetworkSpec } from "../types";
import { runEpisode } from "../lib/sim/episode";
import { evaluateFitness } from "../lib/ga/fitness";

/**
 * Evaluator worker: receives a batch of genomes (packed into one Float32Array
 * for cheap transfer) and returns the fitness of each. The heavy per-episode
 * physics work happens off the main thread so the UI stays responsive.
 */

export interface EvalRequest {
  id: number;
  morph: Morphology;
  terrain: TerrainConfig;
  config: GAConfig;
  task: Task;
  spec: NetworkSpec;
  genomeSize: number;
  /** popSize * genomeSize packed array (transferable). */
  packed: Float32Array;
}

export interface EvalResponse {
  id: number;
  /** popSize fitness values (transferable). */
  fitness: Float32Array;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (ev: MessageEvent<EvalRequest>) => {
  const { id, morph, terrain, config, task, spec, genomeSize, packed } = ev.data;
  const popSize = Math.floor(packed.length / genomeSize);
  const fitness = new Float32Array(popSize);

  for (let i = 0; i < popSize; i++) {
    const genome: Genome = packed.subarray(i * genomeSize, (i + 1) * genomeSize);
    const result = runEpisode(morph, terrain, genome, config, task);
    fitness[i] = evaluateFitness(task, result);
  }

  const response: EvalResponse = { id, fitness };
  (ctx.postMessage as (msg: EvalResponse, transfer?: Transferable[]) => void)(response, [
    fitness.buffer,
  ]);
};

export default {};
