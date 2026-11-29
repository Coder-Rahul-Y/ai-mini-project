"use client";
import { useSimStore } from "../store/useSimStore";
import { MORPHOLOGIES } from "../lib/sim/morphologies";
import type { Morphology, Task, TerrainKind } from "../types";

interface Props {
  parametersLocked: boolean;
  canResume: boolean;
  settingsRequireNewRun: boolean;
  savedCreatures: Morphology[];
  onSelectMorphology: (morphology: Morphology) => void;
  onEvolve: () => void;
  onPause: () => void;
  onResume: () => void;
  onWatchBest: () => void;
  onWatchRandom: () => void;
  onStep: () => void;
  onReset: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
}

const TASKS: Task[] = ["run", "jump", "survive"];
const TERRAINS: TerrainKind[] = ["flat", "obstacles", "holes", "stairs"];

export default function ControlPanel(props: Props) {
  const status = useSimStore((s) => s.status);
  const task = useSimStore((s) => s.task);
  const terrainKind = useSimStore((s) => s.terrainKind);
  const morphology = useSimStore((s) => s.morphology);
  const generation = useSimStore((s) => s.generation);
  const finishGenerationReplay = useSimStore((s) => s.finishGenerationReplay);

  const { setTask, setTerrain, setFinishGenerationReplay } = useSimStore.getState();
  const builtIn = MORPHOLOGIES.some(({ id }) => id === morphology.id);
  const customCreatures = builtIn
    ? props.savedCreatures
    : [morphology, ...props.savedCreatures.filter(({ id }) => id !== morphology.id)];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {status !== "running" ? (
          <button
            onClick={props.onEvolve}
            className="rounded bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            {generation === 0 ? "Evolve" : "Start new run"}
          </button>
        ) : (
          <button
            onClick={props.onPause}
            className="rounded bg-amber-500 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-400"
          >
            Pause
          </button>
        )}
        {status === "paused" && props.canResume && (
          <button onClick={props.onResume} className="rounded bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">
            Resume
          </button>
        )}
        <button onClick={props.onStep} disabled={props.settingsRequireNewRun}
          className="rounded bg-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">
          Step
        </button>
        <button onClick={props.onWatchBest} disabled={props.settingsRequireNewRun}
          className="rounded bg-sky-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
          👁 Watch best
        </button>
        <button onClick={props.onWatchRandom} className="rounded bg-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">
          Watch random
        </button>
        <button type="button" onClick={props.onReset} className="rounded border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
          Reset
        </button>
      </div>
      {props.settingsRequireNewRun && (
        <p className="text-sm text-slate-600">Start a new run to use the changed seed, task, terrain, or hidden layer size.</p>
      )}

      <button
        type="button"
        role="switch"
        aria-checked={finishGenerationReplay}
        onClick={() => setFinishGenerationReplay(!useSimStore.getState().finishGenerationReplay)}
        className="flex w-full items-center justify-between gap-2 rounded border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
      >
        Finish generation replay
        <span
          aria-hidden="true"
          className={`rounded px-2 py-0.5 text-xs font-semibold ${finishGenerationReplay ? "bg-indigo-100 text-indigo-800" : "bg-slate-100 text-slate-600"}`}
        >
          {finishGenerationReplay ? "On" : "Off"}
        </span>
      </button>

      <fieldset disabled={props.parametersLocked} aria-label="Scenario settings" className="grid grid-cols-2 gap-3 disabled:opacity-50">
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500">Task</span>
          <select
            className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={task}
            onChange={(e) => setTask(e.target.value as Task)}
          >
            {TASKS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500">Morphology</span>
          <select
            className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={morphology.id}
            onChange={(e) => {
              const creature = [...MORPHOLOGIES, ...customCreatures].find(({ id }) => id === e.target.value);
              if (creature) props.onSelectMorphology(creature);
            }}
          >
            <optgroup label="Built-in creatures">
              {MORPHOLOGIES.map(({ id, name }) => <option key={id} value={id}>{name.split(" (")[0]}</option>)}
            </optgroup>
            {customCreatures.length > 0 && (
              <optgroup label="Custom creatures">
                {customCreatures.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </optgroup>
            )}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500">Terrain</span>
          <select
            className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
            value={terrainKind}
            onChange={(e) => setTerrain(e.target.value as TerrainKind)}
          >
            {TERRAINS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500">Seed</span>
          <div className="flex items-center gap-2">
            <input
              className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
              value={useSimStore((s) => s.config.seed) as number}
              onChange={(e) => useSimStore.getState().setConfig({ seed: Number(e.target.value) })}
            />
          </div>
        </label>
      </fieldset>

      <div className="flex gap-2">
        <button onClick={props.onExport} disabled={props.settingsRequireNewRun}
          className="rounded bg-slate-200 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-50">
          Export best
        </button>
        <fieldset disabled={props.parametersLocked} className="disabled:opacity-50">
          <label className="block rounded bg-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-300">
            Import
            <input type="file" accept=".json" className="hidden" onChange={(e) => e.target.files?.[0] && props.onImport(e.target.files[0])} />
          </label>
        </fieldset>
      </div>
    </div>
  );
}
