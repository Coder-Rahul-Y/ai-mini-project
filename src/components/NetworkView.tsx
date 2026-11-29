"use client";

import { useEffect, useMemo, useRef } from "react";
import { genomeLayout } from "../lib/nn/genome";
import { networkSpec, OSCILLATOR_FREQS } from "../lib/physics/sensors";
import { DT } from "../lib/physics/world";
import type { NetworkSnapshot } from "../lib/sim/episode";
import type { Genome, Morphology, NetworkSpec } from "../types";

export const NETWORK_REFRESH_SECONDS = 1;

const POSITIVE = "#2563eb";
const NEGATIVE = "#e11d48";
const NEUTRAL = "#94a3b8";

function inputLabels(morphology: Morphology): string[] {
  return [
    ...morphology.bones.map((_, i) => `Bone ${i + 1} angle`),
    ...morphology.muscles.map((_, i) => `Muscle ${i + 1} length`),
    ...morphology.nodes.map((_, i) => `Node ${i + 1} contact`),
    "Body velocity X", "Body velocity Y",
    ...OSCILLATOR_FREQS.flatMap((_, i) => [`Clock ${i + 1} sin`, `Clock ${i + 1} cos`]),
  ];
}

function signalColor(value: number): string {
  if (value === 0) return NEUTRAL;
  return value > 0 ? POSITIVE : NEGATIVE;
}

interface Layer {
  x: number;
  y: number[];
  title: string;
  values?: Float32Array;
}

function drawConnections(
  ctx: CanvasRenderingContext2D, from: Layer, to: Layer,
  genome: Genome | undefined, offset: number, density: number,
) {
  const midpoint = (from.x + to.x) / 2;
  for (const [target, toY] of to.y.entries()) {
    for (const [source, fromY] of from.y.entries()) {
      const weight = genome?.[offset + target * from.y.length + source] ?? 0;
      const strength = Math.min(1, Math.abs(weight));
      ctx.strokeStyle = signalColor(weight);
      ctx.globalAlpha = (weight === 0 ? 0.15 : 0.24 + 0.66 * strength) * density;
      ctx.lineWidth = 0.65 + 2.25 * strength;
      ctx.beginPath();
      ctx.moveTo(from.x, fromY);
      ctx.bezierCurveTo(midpoint, fromY, midpoint, toY, to.x, toY);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function drawNetwork(
  canvas: HTMLCanvasElement, spec: NetworkSpec, labels: string[],
  snapshot: NetworkSnapshot | undefined,
) {
  const { width, height } = canvas.getBoundingClientRect();
  const ctx = canvas.getContext("2d");
  if (!ctx || width === 0 || height === 0) return;
  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  ctx.scale(pixelRatio, pixelRatio);

  const top = 43;
  const bottom = height - 16;
  const { inputSize, hiddenSize, outputSize } = spec;
  const largest = Math.max(inputSize, hiddenSize, outputSize);
  const radius = Math.max(2, Math.min(6, ((bottom - top) / Math.max(1, largest - 1)) * 0.3));
  const createLayer = (x: number, count: number, name: string, values?: Float32Array): Layer => ({
    x: x * width,
    title: `${name} · ${count}`,
    values,
    y: Array.from({ length: count }, (_, i) => count === 1
      ? (top + bottom) / 2
      : top + (bottom - top) * i / (count - 1)),
  });
  const input = createLayer(0.30, inputSize, "Inputs", snapshot?.inputs);
  const hidden = createLayer(0.52, hiddenSize, "Hidden", snapshot?.hidden);
  const output = createLayer(0.73, outputSize, "Outputs", snapshot?.outputs);
  const { outputWeights } = genomeLayout(spec);
  const density = Math.min(1, 23 / largest);

  drawConnections(ctx, input, hidden, snapshot?.genome, 0, density);
  drawConnections(ctx, hidden, output, snapshot?.genome, outputWeights, density);

  ctx.textBaseline = "middle";
  for (const layer of [input, hidden, output]) {
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#475569";
    ctx.fillText(layer.title, layer.x, 17);
    for (const [i, y] of layer.y.entries()) {
      const activation = layer.values?.[i] ?? 0;
      ctx.beginPath();
      ctx.arc(layer.x, y, radius, 0, 2 * Math.PI);
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.fillStyle = signalColor(activation);
      ctx.globalAlpha = Math.abs(activation) * 0.85;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = Math.abs(activation) > 0.05 ? signalColor(activation) : NEUTRAL;
      ctx.stroke();
    }
  }

  ctx.font = "11px system-ui, sans-serif";
  ctx.fillStyle = "#475569";
  const drawLabels = (layer: Layer, align: "left" | "right", name: (index: number) => string) => {
    const gap = (bottom - top) / Math.max(1, layer.y.length - 1);
    const stride = Math.max(1, Math.ceil(15 / gap));
    const x = layer.x + (align === "left" ? radius + 6 : -radius - 6);
    const maxWidth = align === "right" ? x - 3 : width - x - 3;
    ctx.textAlign = align;
    if (maxWidth <= 0) return;
    for (let index = 0; index < layer.y.length; index += stride) {
      ctx.fillText(name(index), x, layer.y[index], maxWidth);
    }
  };
  drawLabels(input, "right", (i) => labels[i]);
  drawLabels(output, "left", (i) => snapshot
    ? `Muscle ${i + 1} · ${snapshot.outputs[i].toFixed(2)}`
    : `Muscle ${i + 1}`);
}

interface Props {
  morphology: Morphology;
  hiddenSize: number;
  snapshot?: NetworkSnapshot;
  label?: string;
  replaying: boolean;
}

export default function NetworkView({ morphology, hiddenSize, snapshot, label, replaying }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const displayedMorphology = snapshot?.morphology ?? morphology;
  const spec = useMemo(() => snapshot?.spec ?? networkSpec(morphology, hiddenSize), [snapshot, morphology, hiddenSize]);
  const labels = useMemo(() => inputLabels(displayedMorphology), [displayedMorphology]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const render = () => drawNetwork(canvas, spec, labels, snapshot);
    render();
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [spec, labels, snapshot]);

  return (
    <section aria-labelledby="network-title" className="flex h-[100dvh] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-slate-100 px-4 py-3">
        <div>
          <h2 id="network-title" className="font-semibold text-slate-900">Neural network</h2>
          <p className="mt-0.5 text-sm text-slate-600">{label ?? "Evolve or watch a creature to see its controller activity."}</p>
        </div>
        {snapshot && (
          <p className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium tabular-nums text-slate-600">
            {replaying ? `Updates every ${NETWORK_REFRESH_SECONDS} s` : "Last sample"} · {(snapshot.stepCount * DT).toFixed(2)} s simulated
          </p>
        )}
      </div>
      <div className="relative min-h-0 flex-1 bg-slate-50/60">
        <canvas ref={canvasRef} role="img"
          aria-label={`Neural network diagram with ${spec.inputSize} inputs, ${spec.hiddenSize} hidden neurons, and ${spec.outputSize} muscle outputs`}
          className="absolute inset-0 block h-full w-full" />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 px-4 py-2 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-3 bg-blue-600" />Positive</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="h-0.5 w-3 bg-rose-600" />Negative</span>
        <span>Thicker links show stronger weights. Stronger node color shows more activity.</span>
      </div>
    </section>
  );
}
