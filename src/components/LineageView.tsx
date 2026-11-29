"use client";

import { useMemo, useState } from "react";
import type { ControllerLineage, LineageParent } from "../lib/ga/evolution";
import { genomeBits, genomeLayout } from "../lib/nn/genome";

export interface GenerationLineage {
  generation: number;
  controller: ControllerLineage;
}

export type DisplayedLineage = GenerationLineage | "random" | "unavailable" | null;

const PAGE_SIZE = 24;
const FIRST_COLOR = "border-indigo-200 bg-indigo-50 text-indigo-900";
const SECOND_COLOR = "border-teal-200 bg-teal-50 text-teal-900";
const NEUTRAL_COLOR = "border-slate-200 bg-white text-slate-800";

function hex(bits: number): string {
  return `0x${bits.toString(16).toUpperCase().padStart(8, "0")}`;
}

function ParentSummary({ second = false, parent, generation, count }: {
  second?: boolean; parent: LineageParent; generation: number; count: number;
}) {
  return (
    <div className={`rounded-lg border p-3 ${second ? SECOND_COLOR : FIRST_COLOR}`}>
      <p className="font-semibold">{second ? "Parent B" : "Parent A"}</p>
      <p className="mt-1 text-xs">Generation {generation} · Controller {parent.index + 1} · Fitness {parent.fitness.toFixed(3)}</p>
      <p className="mt-2 text-sm tabular-nums">{count} inherited values</p>
    </div>
  );
}

function CurrentOrigin({ generation, controller }: GenerationLineage) {
  const origin = controller.origin?.kind;
  const description = origin === "elite" ? "Copied unchanged as an elite."
    : origin === "copy" ? "Copied from one parent before mutation."
    : origin === "crossover" && controller.lastCrossover?.generation === generation ? "Created by crossover in this generation."
    : origin === "crossover" ? "This generation inherited the equivalent of one parent genome before mutation."
    : "Initialized randomly in the starting generation.";
  return <p className="text-sm text-slate-600">{description}</p>;
}

function GenomeInspector({ generation, controller }: GenerationLineage) {
  const [active, setActive] = useState(0);
  const crossover = controller.lastCrossover;
  const current = useMemo(() => genomeBits(controller.genome), [controller.genome]);
  const mix = useMemo(() => {
    if (!crossover) return null;
    const first = genomeBits(crossover.first.genome);
    const second = genomeBits(crossover.second.genome);
    const offspring = genomeBits(crossover.genome);
    const inherited = offspring.map((_, index) => crossover.fromSecondParent[index] ? second[index] : first[index]);
    return { first, second, offspring, inherited };
  }, [crossover]);

  const { hiddenBiases, outputWeights, outputBiases } = genomeLayout(controller.spec);
  const groups = [
    { name: "Input-to-hidden weights", start: 0, end: hiddenBiases },
    { name: "Hidden biases", start: hiddenBiases, end: outputWeights },
    { name: "Hidden-to-output weights", start: outputWeights, end: outputBiases },
    { name: "Output biases", start: outputBiases, end: current.length },
  ];
  const index = Math.min(active, current.length - 1);
  const group = groups.find(({ start, end }) => index >= start && index < end) ?? groups[0];
  const pageStart = group.start + Math.floor((index - group.start) / PAGE_SIZE) * PAGE_SIZE;
  const pageEnd = Math.min(pageStart + PAGE_SIZE, group.end);
  const selectedParent = crossover?.fromSecondParent[index] ? "Parent B" : "Parent A";
  const secondCount = crossover?.fromSecondParent.reduce((sum, value) => sum + value, 0) ?? 0;

  return (
    <div className="space-y-4 px-4 py-4">
      <CurrentOrigin generation={generation} controller={controller} />
      {crossover && mix ? (
        <div>
          <h3 className="text-sm font-semibold text-slate-800">
            Last crossover · Generation {crossover.generation} · Controller {crossover.index + 1}
          </h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <ParentSummary parent={crossover.first} generation={crossover.generation - 1} count={current.length - secondCount} />
            <ParentSummary second parent={crossover.second} generation={crossover.generation - 1} count={secondCount} />
          </div>
        </div>
      ) : (
        <p className="text-sm text-slate-600">This lineage has yet to combine two distinct parent genomes.</p>
      )}

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="block text-sm font-medium text-slate-700">
            Current controller values
            <select value={group.start} onChange={(event) => setActive(Number(event.target.value))}
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
              {groups.map(({ name, start, end }) => (
                <option key={name} value={start}>{name} ({end - start})</option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-2 text-xs tabular-nums text-slate-600">
            <button type="button" disabled={pageStart === group.start} onClick={() => setActive(pageStart - PAGE_SIZE)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1.5 disabled:opacity-40">Previous</button>
            <span>{pageStart - group.start + 1}–{pageEnd - group.start} of {group.end - group.start}</span>
            <button type="button" disabled={pageEnd === group.end} onClick={() => setActive(pageEnd)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1.5 disabled:opacity-40">Next</button>
          </div>
        </div>

        <p className="mt-3 text-xs text-slate-600">
          Each hex code shows the exact 32 bits of one weight or bias.
          {crossover && " Purple and teal show which parent supplied it at the last crossover."}
        </p>
        {mix && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            <span><span aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full bg-amber-500" />Changed in crossover offspring</span>
            <span><span aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full bg-rose-600" />Differs from that offspring now</span>
          </div>
        )}

        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] gap-2">
          {Array.from({ length: pageEnd - pageStart }, (_, position) => {
            const valueIndex = pageStart + position;
            const code = hex(current[valueIndex]);
            const second = crossover?.fromSecondParent[valueIndex] === 1;
            const changedAtCrossover = mix && mix.inherited[valueIndex] !== mix.offspring[valueIndex];
            const changedSince = mix && mix.offspring[valueIndex] !== current[valueIndex];
            const parent = crossover ? (second ? ", Parent B" : ", Parent A") : "";
            const color = crossover ? (second ? SECOND_COLOR : FIRST_COLOR) : NEUTRAL_COLOR;
            return (
              <button type="button" key={valueIndex} aria-pressed={valueIndex === index}
                aria-label={`Value ${valueIndex + 1}, ${code}${parent}${changedAtCrossover ? ", changed in crossover offspring" : ""}${changedSince ? ", differs from crossover offspring now" : ""}`}
                onClick={() => setActive(valueIndex)}
                className={`rounded-md border px-2 py-1.5 text-left ${color} ${valueIndex === index ? "ring-2 ring-slate-700 ring-offset-1" : ""}`}>
                <span className="flex items-center gap-1.5 text-[11px] tabular-nums">
                  Value {valueIndex + 1}
                  {changedAtCrossover && <span aria-hidden="true" className="size-2 rounded-full bg-amber-500" />}
                  {changedSince && <span aria-hidden="true" className="size-2 rounded-full bg-rose-600" />}
                </span>
                <code className="block font-mono text-sm">{code}</code>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 px-3 py-2.5">
        <h3 className="text-sm font-semibold text-slate-800">
          Value {index + 1} · {group.name}{mix && ` · Inherited from ${selectedParent}`}
        </h3>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-600 sm:grid-cols-4">
          {[
            ...(mix ? [
              { label: "Parent A", bits: mix.first[index], color: "text-indigo-800" },
              { label: "Parent B", bits: mix.second[index], color: "text-teal-800" },
              { label: "Crossover offspring", bits: mix.offspring[index], color: "text-slate-900" },
            ] : []),
            { label: "Current controller", bits: current[index], color: "text-slate-900" },
          ].map(({ label, bits, color }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={`mt-0.5 font-mono text-sm ${color}`}>{hex(bits)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export default function LineageView({ displayed }: { displayed: DisplayedLineage }) {
  const sample = displayed && typeof displayed === "object" ? displayed : null;
  return (
    <section aria-labelledby="lineage-title" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-4 py-3">
        <h2 id="lineage-title" className="font-semibold text-slate-900">Parent mixing</h2>
        {sample && (
          <p className="mt-0.5 text-sm text-slate-600">
            Highlighted creature · Generation {sample.generation} · Controller {sample.controller.index + 1}
          </p>
        )}
      </div>
      {sample ? <GenomeInspector generation={sample.generation} controller={sample.controller} /> : (
        <p className="px-4 py-4 text-sm text-slate-600">
          {displayed === "random" ? "This controller was initialized randomly." :
            displayed === "unavailable" ? "Parent data is unavailable for this controller." :
            "Evolve a population to see how the highlighted controller was formed."}
        </p>
      )}
    </section>
  );
}
