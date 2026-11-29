import type { Genome, NetworkSpec } from "@/types";
import type { RNG } from "../rng";
import { randGaussian } from "../rng";

/**
 * A genome is just the flat weight vector of a feedforward network. This module
 * converts between the flat array and the network, and handles serialisation.
 *
 * Layout (all entries as one flat Float32Array):
 *   input->hidden weights : inputSize * hiddenSize
 *   hidden biases         : hiddenSize
 *   hidden->output weights: hiddenSize * outputSize
 *   output biases         : outputSize
 */

export function genomeLayout({ inputSize, hiddenSize, outputSize }: NetworkSpec) {
  const hiddenBiases = inputSize * hiddenSize;
  const outputWeights = hiddenBiases + hiddenSize;
  const outputBiases = outputWeights + hiddenSize * outputSize;
  return { hiddenBiases, outputWeights, outputBiases };
}

export function genomeSize(spec: NetworkSpec): number {
  return genomeLayout(spec).outputBiases + spec.outputSize;
}

/** View a genome's exact IEEE 754 bit patterns, including signed zero. */
export function genomeBits(genome: Genome): Uint32Array {
  return new Uint32Array(genome.buffer, genome.byteOffset, genome.length);
}

/**
 * Create a random genome.
 *
 * Weights use a small He-like scale so the network starts stable. Biases are
 * initialised larger on purpose: a memoryless net with near-zero outputs keeps
 * muscles at their neutral length (static equilibrium) and the founding
 * population cannot move, leaving evolution no gradient. Bigger bias variance
 * spreads initial outputs so newly-evolved creatures actually drive their
 * muscles — the bootstrap that "run/jump" evolution needs.
 */
export function randomGenome(spec: NetworkSpec, rng: RNG): Genome {
  const g = new Float32Array(genomeSize(spec));

  const { hiddenBiases, outputWeights, outputBiases } = genomeLayout(spec);

  const weightScale = Math.sqrt(2 / (spec.inputSize + spec.hiddenSize));
  const hiddenBiasScale = 0.8;
  const outputBiasScale = 1.0;

  for (let i = 0; i < g.length; i++) {
    if (i >= hiddenBiases && i < outputWeights) {
      g[i] = randGaussian(rng, hiddenBiasScale);
    } else if (i >= outputBiases) {
      g[i] = randGaussian(rng, outputBiasScale);
    } else {
      g[i] = randGaussian(rng, weightScale);
    }
  }
  return g;
}

/** All-zero genome — used as a sanity check (should score near zero). */
export function zeroGenome(spec: NetworkSpec): Genome {
  return new Float32Array(genomeSize(spec));
}

/** Empty-game / no-op genome for tests. */
export function cloneGenome(g: Genome): Genome {
  return new Float32Array(g);
}

/** Convert a typed array genome to a plain number[] for export / messaging. */
export function genomeToArray(g: Genome): number[] {
  return Array.from(g);
}

/** Convert a plain number[] back to a Float32Array genome. */
export function arrayToGenome(arr: number[], size: number): Genome {
  const g = new Float32Array(size);
  for (let i = 0; i < size && i < arr.length; i++) g[i] = arr[i];
  return g;
}
