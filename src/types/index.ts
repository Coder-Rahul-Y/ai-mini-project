/**
 * Shared TypeScript types for the neuroevolution creature simulator.
 *
 * Everyone (physics, NN, GA, workers, UI) codes against these interfaces.
 */

/** A plain {x, y} vector (kept framework-agnostic for persistence). */
export interface Vec2Like {
  x: number;
  y: number;
}

/* ---------------------------------- Morphology ---------------------------------- */

/** A circular dynamic body making up one part of a creature. */
export interface NodeDef {
  x: number;
  y: number;
  /** Circle radius in metres. */
  radius?: number;
  /** Density, roughly equivalent to mass for these shapes. */
  mass?: number;
  friction?: number;
}

/** A rigid connection between two nodes by index. */
export interface BoneDef {
  a: number;
  b: number;
}

/** A numerical anchor refers to a node. A bone anchor refers to its midpoint. */
export type MuscleAnchor = number | { bone: number };

/** A length-controlled spring connecting two anchors. */
export interface MuscleDef {
  a: MuscleAnchor;
  b: MuscleAnchor;
  /**
   * Fraction of the base rest length. `minScale=0.5` means the muscle can
   * contract to 50% of its relaxed length, `maxScale=1.2` stretch to 120%.
   */
  minScale?: number;
  maxScale?: number;
}

export interface FallMarkers {
  torsoBone?: number;
  upperNodes?: number[];
  /** Single-node marker used by older saved creatures and exports. */
  upperNode?: number;
}

/** A complete creature body plan (pure data — no physics). */
export interface Morphology {
  id: string;
  name: string;
  nodes: NodeDef[];
  bones: BoneDef[];
  muscles: MuscleDef[];
  /** Optional parts used to detect a fall when scoring Run episodes. */
  fallMarkers?: FallMarkers;
}

/* ---------------------------------- Genetic algorithm ---------------------------------- */

/** A genome is just a flat array of network weights. */
export type Genome = Float32Array;

export interface GAConfig {
  populationSize: number;
  /** Probability that any single weight is mutated. */
  mutationRate: number;
  /** Standard deviation of the gaussian noise added on mutation. */
  mutationSigma: number;
  /** Probability of performing uniform crossover (else copy parent 1). */
  crossoverProb: number;
  /** Number of top individuals preserved unchanged each generation. */
  eliteCount: number;
  /** Tournament size for parent selection. */
  tournamentSize: number;
  /** Number of hidden neurons in the feedforward network. */
  hiddenSize: number;
  /** Maximum physics steps in one episode. */
  maxSteps: number;
  /** PRNG seed — the same seed yields the same run (deterministic claim). */
  seed: number;
}

export interface FitnessStats {
  generation: number;
  best: number;
  avg: number;
  worst: number;
}

export interface GenomeWithFitness {
  genome: Genome;
  fitness: number;
}

/* ---------------------------------- Network ---------------------------------- */

export interface NetworkSpec {
  inputSize: number;
  hiddenSize: number;
  outputSize: number;
}

/* ---------------------------------- Persistence / export ---------------------------------- */

/** A serializable snapshot of a best genome + its config for export/import. */
export interface ExportBundle {
  app: string;
  version: number;
  seed: number;
  task: "run";
  terrain: "flat";
  morphology: Morphology;
  // genome as regular array so it can be JSON.stringify'd
  genome: number[];
  fitness: number;
  generation: number;
  config: Omit<GAConfig, "seed"> & { seed: number };
}
