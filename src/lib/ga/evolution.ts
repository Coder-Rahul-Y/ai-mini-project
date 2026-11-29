import type { FitnessStats, GAConfig, Genome, Morphology, NetworkSpec, Task, TerrainConfig } from "../../types";
import type { EvalRequest, EvalResponse } from "../../workers/evaluator.worker";
import type { CloneableRNG } from "../rng";
import { mulberry32 } from "../rng";
import { genomeSize, genomeToArray } from "../nn/genome";
import { networkSpec } from "../physics/sensors";
import { runEpisode } from "../sim/episode";
import { evaluateFitness } from "./fitness";
import { initPopulation, evolveGeneration, summarizeFitness } from "./population";
import type { EvaledPopulation } from "./population";

interface ScoredGeneration {
  evaluated: EvaledPopulation;
  rng: CloneableRNG;
  stats: Omit<FitnessStats, "generation">;
  bestGenome: number[];
  population: number[][];
  bestIndex: number;
  maxSteps: number;
}

/**
 * Client-side evolution controller.
 *
 * - Spawns `hardwareConcurrency - 1` evaluator workers.
 * - Drives generation -> population -> next-generation, updating the Zustand
 *   store every generation so the chart/labels can re-render.
 * - Falls back to inline, main-thread evaluation when workers are unavailable
 *   (e.g. some static-export or older environments).
 */

export class EvolutionController {
  private workers: Worker[] = [];
  private nextWorker = 0;
  private nextId = 0;
  private pending = new Map<number, {
    resolve: (fitness: Float32Array) => void;
    reject: (error: Error) => void;
  }>();
  private lastEvaluated: EvaledPopulation | null = null;
  private spec: NetworkSpec;
  private rng: CloneableRNG;
  private disposed = false;

  constructor(private opts: {
    config: GAConfig;
    morph: Morphology;
    terrain: TerrainConfig;
    task: Task;
  }) {
    this.spec = networkSpec(opts.morph, opts.config.hiddenSize);
    this.rng = mulberry32(opts.config.seed);

    if (typeof Worker !== "undefined") {
      this.spawnWorkers();
    }
  }

  get genomeSize(): number {
    return genomeSize(this.spec);
  }

  private spawnWorkers(): void {
    const desired = Math.max(1, (navigator.hardwareConcurrency || 2) - 1);
    for (let i = 0; i < desired; i++) {
      const w = new Worker(
        new URL("../../workers/evaluator.worker.ts", import.meta.url),
        { type: "module" }
      );
      w.onmessage = (ev: MessageEvent<EvalResponse>) => {
        const evaluation = this.pending.get(ev.data.id);
        if (evaluation) {
          this.pending.delete(ev.data.id);
          evaluation.resolve(ev.data.fitness);
        }
      };
      this.workers.push(w);
    }
  }

  /** Evaluate a single genome on the main thread (fallback + watch mode). */
  evaluateOne(genome: Genome, config = this.opts.config): number {
    const result = runEpisode(this.opts.morph, this.opts.terrain, genome, config, this.opts.task);
    return evaluateFitness(this.opts.task, result);
  }

  /** Evaluate the whole population (workers when possible). */
  private async evaluatePopulation(population: Genome[], config: GAConfig): Promise<number[]> {
    if (this.workers.length === 0) {
      return population.map((g) => this.evaluateOne(g, config));
    }
    return this.evaluateWithWorkers(population, config);
  }

  private evaluateWithWorkers(pop: Genome[], config: GAConfig): Promise<number[]> {
    const gs = this.genomeSize;
    const n = this.workers.length;
    const chunk = Math.ceil(pop.length / n);
    const jobs: Promise<Float32Array>[] = [];

    for (let w = 0; w < n; w++) {
      const start = w * chunk;
      const end = Math.min(pop.length, start + chunk);
      if (start >= end) break;
      const size = end - start;
      const packed = new Float32Array(size * gs);
      for (let i = 0; i < size; i++) {
        packed.set(pop[start + i], i * gs);
      }
      jobs.push(this.dispatch(w, packed, config));
    }

    return Promise.all(jobs).then((chunks) => {
      const all: number[] = [];
      for (const c of chunks) for (let i = 0; i < c.length; i++) all.push(c[i]);
      return all;
    });
  }

  private dispatch(workerIndex: number, packed: Float32Array, config: GAConfig): Promise<Float32Array> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      const req: EvalRequest = {
        id,
        morph: this.opts.morph,
        terrain: this.opts.terrain,
        config,
        task: this.opts.task,
        spec: this.spec,
        genomeSize: this.genomeSize,
        packed,
      };
      this.workers[workerIndex].postMessage(req, [packed.buffer]);
    });
  }

  /** Score the next generation without advancing the lineage until it is displayed. */
  async previewGeneration(config: GAConfig): Promise<ScoredGeneration> {
    const rng = this.rng.clone();
    const population = this.lastEvaluated
      ? evolveGeneration(this.lastEvaluated, config, rng).nextPopulation
      : initPopulation(config.populationSize, this.spec, config.seed);
    const fitness = await this.evaluatePopulation(population, config);

    let bestIdx = 0;
    for (let i = 1; i < fitness.length; i++) if (fitness[i] > fitness[bestIdx]) bestIdx = i;

    return {
      evaluated: { population, fitness },
      rng,
      stats: summarizeFitness(fitness),
      bestGenome: genomeToArray(population[bestIdx]),
      population: population.map(genomeToArray),
      bestIndex: bestIdx,
      maxSteps: config.maxSteps,
    };
  }

  commitGeneration(generation: ScoredGeneration): void {
    this.lastEvaluated = generation.evaluated;
    this.rng = generation.rng;
  }

  /** Advance one generation for callers that do not need speculative evaluation. */
  async runGeneration(maxSteps = this.opts.config.maxSteps): Promise<ScoredGeneration> {
    const generation = await this.previewGeneration({ ...this.opts.config, maxSteps });
    this.commitGeneration(generation);
    return generation;
  }

  dispose(): void {
    this.disposed = true;
    for (const w of this.workers) w.terminate();
    this.workers = [];
    for (const evaluation of this.pending.values()) {
      evaluation.reject(new DOMException("Evaluation cancelled", "AbortError"));
    }
    this.pending.clear();
  }
}
