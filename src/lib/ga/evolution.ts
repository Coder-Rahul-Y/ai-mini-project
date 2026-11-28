import type { GAConfig, Genome, Morphology, NetworkSpec, Task, TerrainConfig } from "../../types";
import type { EvalRequest, EvalResponse } from "../../workers/evaluator.worker";
import type { RNG } from "../rng";
import { mulberry32 } from "../rng";
import { genomeSize, genomeToArray } from "../nn/genome";
import { networkSpec } from "../physics/sensors";
import { runEpisode } from "../sim/episode";
import { evaluateFitness } from "./fitness";
import { initPopulation, evolveGeneration } from "./population";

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
  private pending = new Map<number, (f: Float32Array) => void>();
  private population: Genome[];
  private spec: NetworkSpec;
  private rng: RNG;
  private disposed = false;

  constructor(private opts: {
    config: GAConfig;
    morph: Morphology;
    terrain: TerrainConfig;
    task: Task;
  }) {
    this.spec = networkSpec(opts.morph, opts.config.hiddenSize);
    this.rng = mulberry32(opts.config.seed);
    this.population = initPopulation(opts.config.populationSize, this.spec, opts.config.seed);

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
        const resolve = this.pending.get(ev.data.id);
        if (resolve) {
          this.pending.delete(ev.data.id);
          resolve(ev.data.fitness);
        }
      };
      this.workers.push(w);
    }
  }

  /** Evaluate a single genome on the main thread (fallback + watch mode). */
  evaluateOne(genome: Genome): number {
    const result = runEpisode(this.opts.morph, this.opts.terrain, genome, this.opts.config);
    return evaluateFitness(this.opts.task, result);
  }

  /** Evaluate the whole population (workers when possible). */
  private async evaluatePopulation(): Promise<number[]> {
    if (this.workers.length === 0) {
      return this.population.map((g) => this.evaluateOne(g));
    }
    return this.evaluateWithWorkers();
  }

  private evaluateWithWorkers(): Promise<number[]> {
    const pop = this.population;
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
      jobs.push(this.dispatch(w, packed));
    }

    return Promise.all(jobs).then((chunks) => {
      const all: number[] = [];
      for (const c of chunks) for (let i = 0; i < c.length; i++) all.push(c[i]);
      return all;
    });
  }

  private dispatch(workerIndex: number, packed: Float32Array): Promise<Float32Array> {
    return new Promise((resolve) => {
      const id = this.nextId++;
      this.pending.set(id, resolve);
      const req: EvalRequest = {
        id,
        morph: this.opts.morph,
        terrain: this.opts.terrain,
        config: this.opts.config,
        task: this.opts.task,
        spec: this.spec,
        genomeSize: this.genomeSize,
        packed,
      };
      this.workers[workerIndex].postMessage(req, [packed.buffer]);
    });
  }

  /** Advance one generation and return its summary + best genome. */
  async runGeneration(): Promise<{
    stats: { best: number; avg: number; worst: number };
    bestGenome: number[];
    /** The evaluated generation, used by the main thread for live replay. */
    population: number[][];
    bestIndex: number;
  }> {
    const fitness = await this.evaluatePopulation();

    // Best individual of THIS generation (before evolving).
    let bestIdx = 0;
    for (let i = 1; i < fitness.length; i++) if (fitness[i] > fitness[bestIdx]) bestIdx = i;
    const bestGenome = genomeToArray(this.population[bestIdx]);
    const evaluatedPopulation = this.population.map((genome) => genomeToArray(genome));

    const { nextPopulation, nextRng, stats } = evolveGeneration(
      { population: this.population, fitness },
      this.opts.config,
      this.rng
    );

    this.population = nextPopulation;
    this.rng = nextRng;

    return {
      stats: { best: stats.best, avg: stats.avg, worst: stats.worst },
      bestGenome,
      population: evaluatedPopulation,
      bestIndex: bestIdx,
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const w of this.workers) w.terminate();
    this.workers = [];
    this.pending.clear();
  }
}
