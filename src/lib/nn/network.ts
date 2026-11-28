import type { Genome, NetworkSpec } from "@/types";

/**
 * Fixed feedforward network: inputs → hidden (tanh) → outputs (tanh).
 * The weights live in the genome (a Float32Array), so "running the network"
 * and "reading the genome" are the same operation.
 *
 * The number of weights equals `genomeSize(spec)`; see genome.ts for layout.
 */

const tanh = (v: number): number => Math.tanh(v);

export function forward(inputs: Float32Array | number[], genome: Genome, spec: NetworkSpec): Float32Array {
  const { inputSize, hiddenSize, outputSize } = spec;
  // Layout (same as genomeSize in genome.ts):
  //   input->hidden weights : inputSize * hiddenSize
  //   hidden biases         : hiddenSize
  //   hidden->output weights: hiddenSize * outputSize
  //   output biases         : outputSize
  const hBiasBase = inputSize * hiddenSize;
  const h2oBase = hBiasBase + hiddenSize;
  const oBiasBase = h2oBase + hiddenSize * outputSize;

  const hidden = new Float32Array(hiddenSize);
  for (let h = 0; h < hiddenSize; h++) {
    let sum = genome[hBiasBase + h]; // hidden bias
    for (let i = 0; i < inputSize; i++) {
      sum += inputs[i] * genome[h * inputSize + i]; // input->hidden weight
    }
    hidden[h] = tanh(sum);
  }

  const out = new Float32Array(outputSize);
  for (let o = 0; o < outputSize; o++) {
    let sum = genome[oBiasBase + o]; // output bias
    for (let h = 0; h < hiddenSize; h++) {
      sum += hidden[h] * genome[h2oBase + o * hiddenSize + h]; // hidden->output weight
    }
    out[o] = tanh(sum);
  }
  return out;
}

/**
 * Map a network output in [-1, 1] to the absolute target length for one muscle.
 *   target = rest * (minScale + (out + 1)/2 * (maxScale - minScale))
 */
export function outputToLength(out: number, restLength: number, minScale: number, maxScale: number): number {
  const t = (out + 1) / 2; // [0, 1]
  return restLength * (minScale + t * (maxScale - minScale));
}