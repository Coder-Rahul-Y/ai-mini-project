import type { FitnessStats, GAConfig, Genome, Morphology, NetworkSpec } from "../../types";
import type { EvalRequest, EvalResponse } from "../../workers/evaluator.worker";
import type { CloneableRNG } from "../rng";
import { mulberry32 } from "../rng";
import { genomeBits, genomeSize, genomeToArray } from "../nn/genome";
import { networkSpec } from "../physics/sensors";
import { runEpisode } from "../sim/episode";
import { evaluateFitness } from "./fitness";
import { initPopulation, evolveGeneration, summarizeFitness } from "./population";
import type { EvaledPopulation, GenomeOrigin } from "./population";

export interface LineageParent {
  genome: Genome;
  index: number;
  fitness: number;
}

export interface ControllerLineage {
  spec: NetworkSpec;
  genome: Genome;
  index: number;
  origin?: GenomeOrigin<LineageParent>;
  lastCrossover?: ControllerCrossover;
}

export interface ControllerCrossover {
  generation: number;
  index: number;
  genome: Genome;
  first: LineageParent;
  second: LineageParent;
  fromSecondParent: Uint8Array;
}

interface GenerationHistory {
  evaluated: EvaledPopulation;
  generation: number;
  lastCrossovers: Array<ControllerCrossover | undefined>;
}

interface ScoredGeneration extends GenerationHistory {
  rng: CloneableRNG;
  stats: Omit<FitnessStats, "generation">;
  bestGenome: number[];
  bestLineage: ControllerLineage;
  population: number[][];
  bestIndex: number;
  maxSteps: number;
}

function parentAt({ population, fitness }: EvaledPopulation, index: number): LineageParent {
  return { index, genome: population[index], fitness: fitness[index] };
}

function resolveParents(origin: GenomeOrigin, previous: EvaledPopulation): GenomeOrigin<LineageParent> {
  const first = parentAt(previous, origin.first);
  return origin.kind === "crossover"
    ? { ...origin, first, second: parentAt(previous, origin.second) }
    : { ...origin, first };
}

function traceCrossover(
  previous: GenerationHistory, origin: GenomeOrigin, genome: Genome, index: number, generation: number,
): ControllerCrossover | undefined {
  const earlier = previous.lastCrossovers[origin.first];
  if (origin.kind !== "crossover" || origin.first === origin.second) return earlier;

  const { fromSecondParent } = origin;
  const secondEarlier = previous.lastCrossovers[origin.second];
  if (!fromSecondParent.includes(0)) return secondEarlier;
  if (!fromSecondParent.includes(1)) return earlier;

  const first = parentAt(previous.evaluated, origin.first);
  const second = parentAt(previous.evaluated, origin.second);
  const firstBits = genomeBits(first.genome);
  const secondBits = genomeBits(second.genome);
  // Identical genomes carry the newest meaningful crossover from either contributor.
  if (firstBits.every((bits, i) => bits === secondBits[i])) {
    return (secondEarlier?.generation ?? 0) > (earlier?.generation ?? 0) ? secondEarlier : earlier;
  }
  return { generation, index, genome, first, second, fromSecondParent };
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
  private lastGeneration: GenerationHistory | null = null;
  private spec: NetworkSpec;
  private rng: CloneableRNG;
  private disposed = false;

  constructor(private opts: {
    config: GAConfig;
    morph: Morphology;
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
    return evaluateFitness(runEpisode(this.opts.morph, genome, config));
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
        config,
        genomeSize: this.genomeSize,
        packed,
      };
      this.workers[workerIndex].postMessage(req, [packed.buffer]);
    });
  }

  /** Score the next generation without advancing the lineage until it is displayed. */
  async previewGeneration(config: GAConfig): Promise<ScoredGeneration> {
    const rng = this.rng.clone();
    const previous = this.lastGeneration;
    const generation = (previous?.generation ?? 0) + 1;
    const bred = previous && evolveGeneration(previous.evaluated, config, rng);
    const population = bred?.nextPopulation ?? initPopulation(config.populationSize, this.spec, config.seed);
    const lastCrossovers = previous && bred
      ? bred.origins.map((origin, index) => traceCrossover(previous, origin, population[index], index, generation))
      : population.map(() => undefined);
    const fitness = await this.evaluatePopulation(population, config);

    let bestIdx = 0;
    for (let i = 1; i < fitness.length; i++) if (fitness[i] > fitness[bestIdx]) bestIdx = i;

    return {
      evaluated: { population, fitness },
      generation,
      lastCrossovers,
      rng,
      stats: summarizeFitness(fitness),
      bestGenome: genomeToArray(population[bestIdx]),
      bestLineage: {
        spec: this.spec,
        genome: population[bestIdx],
        index: bestIdx,
        origin: previous && bred ? resolveParents(bred.origins[bestIdx], previous.evaluated) : undefined,
        lastCrossover: lastCrossovers[bestIdx],
      },
      population: population.map(genomeToArray),
      bestIndex: bestIdx,
      maxSteps: config.maxSteps,
    };
  }

  commitGeneration(generation: ScoredGeneration): void {
    this.lastGeneration = {
      evaluated: generation.evaluated,
      generation: generation.generation,
      lastCrossovers: generation.lastCrossovers,
    };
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
