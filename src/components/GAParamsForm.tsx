"use client";
import { useSimStore, DEFAULT_CONFIG } from "../store/useSimStore";

const FIELDS: Array<{ key: keyof typeof DEFAULT_CONFIG; label: string; min: number; max: number; step: number }> = [
  { key: "populationSize", label: "Population", min: 4, max: 500, step: 1 },
  { key: "mutationRate", label: "Mutation rate", min: 0, max: 0.5, step: 0.01 },
  { key: "mutationSigma", label: "Mutation σ", min: 0, max: 1, step: 0.01 },
  { key: "crossoverProb", label: "Crossover prob", min: 0, max: 1, step: 0.05 },
  { key: "eliteCount", label: "Elites", min: 0, max: 30, step: 1 },
  { key: "tournamentSize", label: "Tournament size", min: 2, max: 12, step: 1 },
  { key: "hiddenSize", label: "Hidden neurons", min: 1, max: 40, step: 1 },
  { key: "maxSteps", label: "Max steps", min: 50, max: 2000, step: 50 },
];

export default function GAParamsForm() {
  const config = useSimStore((s) => s.config);
  const setConfig = useSimStore((s) => s.setConfig);

  return (
    <div className="space-y-3">
      <div className="text-sm font-semibold text-slate-600">Genetic algorithm</div>
      <div className="grid grid-cols-2 gap-3">
        {FIELDS.map((f) => (
          <label key={f.key} className="block">
            <span className="mb-1 block text-xs text-slate-500">{f.label}</span>
            <input
              type="number"
              className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
              value={config[f.key] as number}
              min={f.min}
              max={f.max}
              step={f.step}
              onChange={(e) => setConfig({ [f.key]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <button
        onClick={() => setConfig({ seed: Math.floor(Math.random() * 100000) })}
        className="rounded bg-slate-100 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-200"
      >
        🎲 New random seed
      </button>
    </div>
  );
}