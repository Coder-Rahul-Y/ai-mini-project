"use client";
import { useState } from "react";
import { DT } from "../lib/physics/world";
import { useSimStore, DEFAULT_CONFIG } from "../store/useSimStore";

const FIELDS: Array<{ key: keyof typeof DEFAULT_CONFIG; label: string; min: number; max: number; step: number }> = [
  { key: "populationSize", label: "Population", min: 4, max: 500, step: 1 },
  { key: "mutationRate", label: "Mutation rate", min: 0, max: 0.5, step: 0.01 },
  { key: "mutationSigma", label: "Mutation σ", min: 0, max: 1, step: 0.01 },
  { key: "crossoverProb", label: "Crossover prob", min: 0, max: 1, step: 0.05 },
  { key: "eliteCount", label: "Elites", min: 0, max: 30, step: 1 },
  { key: "tournamentSize", label: "Tournament size", min: 2, max: 12, step: 1 },
  { key: "hiddenSize", label: "Hidden neurons", min: 1, max: 40, step: 1 },
];

function NumberSetting({ label, value, min, max, step, onCommit }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-slate-500">{label}</span>
      <input
        type="number"
        className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
        value={draft ?? value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setDraft(e.currentTarget.value)}
        onBlur={(e) => {
          const input = e.currentTarget;
          if (draft !== null && input.validity.valid && Number.isFinite(input.valueAsNumber) &&
            input.valueAsNumber !== value) {
            onCommit(input.valueAsNumber);
          }
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}

export default function GAParamsForm({ parametersLocked }: { parametersLocked: boolean }) {
  const config = useSimStore((s) => s.config);
  const setConfig = useSimStore((s) => s.setConfig);
  const stepsPerSecond = 1 / DT;

  return (
    <fieldset disabled={parametersLocked} className="space-y-3 disabled:opacity-50">
      <legend className="text-sm font-semibold text-slate-600">Genetic algorithm</legend>
      <div className="grid grid-cols-2 gap-3">
        {FIELDS.map((f) => (
          <NumberSetting key={f.key} label={f.label} value={config[f.key]}
            min={f.min} max={f.max} step={f.step}
            onCommit={(value) => setConfig({ [f.key]: value })}
          />
        ))}
        <NumberSetting label="Episode duration (seconds)" value={config.maxSteps / stepsPerSecond}
          min={1} max={40} step={DT}
          onCommit={(value) => setConfig({ maxSteps: Math.round(value * stepsPerSecond) })}
        />
      </div>
      <button
        onClick={() => setConfig({ seed: Math.floor(Math.random() * 100000) })}
        className="rounded bg-slate-100 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-200"
      >
        🎲 New random seed
      </button>
    </fieldset>
  );
}
