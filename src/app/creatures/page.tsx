"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import CreatureDrawing from "../../components/CreatureDrawing";
import type { DrawingTool } from "../../components/CreatureDrawing";
import FallMarkerMenu from "../../components/FallMarkerMenu";
import {
  CREATURE_STORAGE_KEY,
  getUpperBodyNodes,
  readSavedCreatures,
  validateCreature,
  writeSavedCreatures,
} from "../../lib/sim/customCreatures";
import { DEFAULT_MORPHOLOGY_ID, getMorphology } from "../../lib/sim/morphologies";
import type { FallMarkers, Morphology, MuscleAnchor } from "../../types";

const TOOLS: { id: DrawingTool; label: string; help: string }[] = [
  { id: "node", label: "Add node", help: "Tap the grid to place a body node." },
  { id: "bone", label: "Bone", help: "Select two nodes to create a rigid connection." },
  { id: "muscle", label: "Muscle", help: "Select two nodes or highlighted bone midpoints to attach a muscle." },
  { id: "move", label: "Move", help: "Drag a node to reposition it." },
  { id: "erase", label: "Erase", help: "Tap a connection or node to remove it." },
];

const EMPTY_CREATURE: Morphology = { id: "", name: "", nodes: [], bones: [], muscles: [] };

export default function CreatureEditorPage() {
  const [draft, setDraft] = useState(EMPTY_CREATURE);
  const [saved, setSaved] = useState<Morphology[]>([]);
  const [tool, setTool] = useState<DrawingTool>("node");
  const [selected, setSelected] = useState<MuscleAnchor | null>(null);
  const [fallPreview, setFallPreview] = useState<FallMarkers | null>(null);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);
  const selectedNodeIndex = typeof selected === "number" ? selected : null;
  const selectedNode = selectedNodeIndex === null ? null : draft.nodes[selectedNodeIndex];
  const torsoBone = draft.fallMarkers?.torsoBone;
  const upperNodes = getUpperBodyNodes(draft.fallMarkers);

  useEffect(() => {
    setSaved(readSavedCreatures());
    function sync(event: StorageEvent) {
      if (event.key === CREATURE_STORAGE_KEY || event.key === null) setSaved(readSavedCreatures());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function changeDraft(next: Morphology) {
    setDraft(next);
    setNotice(null);
  }

  function changeFallMarkers(torsoBone: number | undefined, upperNodes: number[]) {
    changeDraft({
      ...draft,
      fallMarkers: torsoBone === undefined && upperNodes.length === 0 ? undefined : { torsoBone, upperNodes },
    });
  }

  function openDraft(creature: Morphology) {
    changeDraft(creature);
    setSelected(null);
    setFallPreview(null);
    setTool(creature.nodes.length ? "move" : "node");
  }

  function showError(message: string) {
    setNotice({ message, error: true });
  }

  function openTipper() {
    const tipper = getMorphology(DEFAULT_MORPHOLOGY_ID);
    openDraft({
      ...tipper,
      id: "",
      name: "My Tipper",
      nodes: tipper.nodes.map((node) => ({ ...node, x: node.x - 0.225, y: node.y + 1.2 })),
    });
  }

  function saveCreature() {
    const name = draft.name.trim();
    const error = validateCreature({ ...draft, name });
    if (error) return showError(error);

    const randomId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, "0")).join("");
    const creature = { ...draft, name, id: draft.id || `custom-${randomId()}` };
    const latest = readSavedCreatures();
    const next = latest.some(({ id }) => id === creature.id)
      ? latest.map((entry) => entry.id === creature.id ? creature : entry)
      : [...latest, creature];
    try {
      writeSavedCreatures(next);
      setDraft(creature);
      setSaved(next);
      setNotice({ message: `Saved “${name}”.`, error: false });
    } catch {
      showError("This browser could not save the creature. Check your available storage and try again.");
    }
  }

  function deleteCreature(creature: Morphology) {
    if (!window.confirm(`Delete “${creature.name}” from this browser?`)) return;
    const next = readSavedCreatures().filter(({ id }) => id !== creature.id);
    try {
      writeSavedCreatures(next);
      setSaved(next);
      if (draft.id === creature.id) openDraft(EMPTY_CREATURE);
      setNotice({ message: `Deleted “${creature.name}”.`, error: false });
    } catch {
      showError("This browser could not delete the creature.");
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Creature editor</h1>
        <Link href="/simulator" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50">
          Open simulator →
        </Link>
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4" aria-label="Drawing tools">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {TOOLS.map(({ id, label }) => (
              <button type="button" key={id} aria-pressed={tool === id}
                onClick={() => { setTool(id); setSelected(null); }}
                className={`rounded-md px-3 py-2 text-sm font-semibold ${tool === id
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <CreatureDrawing creature={draft} tool={tool} selected={selected} fallPreview={fallPreview}
            onSelect={setSelected} onChange={changeDraft} onError={showError} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
            <p className="text-slate-600">
              {(tool === "bone" || tool === "muscle") && selected !== null
                ? `${typeof selected === "number" ? `Node ${selected + 1}` : `Bone ${selected.bone + 1} midpoint`} selected. Choose the other ${tool === "bone" ? "node" : "anchor"}.`
                : TOOLS.find(({ id }) => id === tool)?.help}
            </p>
            <button type="button" onClick={openTipper} className="font-medium text-indigo-700 hover:underline">
              Load Tipper example
            </button>
          </div>
        </section>

        <div className="space-y-4">
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Creature details">
            <label className="block text-sm font-medium text-slate-700">
              Creature name
              <input value={draft.name} maxLength={60} placeholder="e.g. Springtail"
                onChange={(event) => changeDraft({ ...draft, name: event.target.value })}
                className="mt-1.5 block w-full rounded-md border border-slate-300 px-3 py-2 text-slate-900"
              />
            </label>

            {selectedNode && (tool === "move" || tool === "node") && (
              <fieldset className="space-y-2 rounded-lg bg-slate-50 p-3">
                <legend className="px-1 text-sm font-semibold text-slate-700">Node {(selectedNodeIndex ?? 0) + 1}</legend>
                {([
                  { key: "friction", label: "Friction", min: 0, max: 1, step: 0.05, defaultValue: 0.7 },
                  { key: "mass", label: "Density", min: 0.2, max: 5, step: 0.1, defaultValue: 1 },
                ] as const).map(({ key, label, min, max, step, defaultValue }) => (
                  <label key={key} className="block text-sm text-slate-700">
                    <span className="flex justify-between"><span>{label}</span><span>{selectedNode[key] ?? defaultValue}</span></span>
                    <input type="range" min={min} max={max} step={step} value={selectedNode[key] ?? defaultValue}
                      onChange={(event) => {
                        const value = event.target.valueAsNumber;
                        changeDraft({
                          ...draft,
                          nodes: draft.nodes.map((node, i) => i === selectedNodeIndex ? { ...node, [key]: value } : node),
                        });
                      }}
                      className="block w-full accent-indigo-600"
                    />
                  </label>
                ))}
              </fieldset>
            )}

            {draft.nodes.length > 0 && (
              <fieldset className="space-y-2 rounded-lg bg-slate-50 p-3" aria-describedby="fall-marker-help">
                <legend className="px-1 text-sm font-semibold text-slate-700">Fall detection in Run mode</legend>
                <p id="fall-marker-help" className="text-sm text-slate-600">
                  Optional. Mark a torso bone that starts more vertical than horizontal and any upper-body nodes that should stay off the terrain.
                </p>
                <FallMarkerMenu label="Torso bone" selected={torsoBone === undefined ? [] : [torsoBone]}
                  options={draft.bones.map(({ a, b }, index) => `Bone ${index + 1} (nodes ${a + 1} and ${b + 1})`)}
                  onChange={([index]) => changeFallMarkers(index, upperNodes)}
                  onPreview={([index]) => setFallPreview({ torsoBone: index })}
                />
                <FallMarkerMenu label="Upper-body nodes" selected={upperNodes} multiple
                  options={draft.nodes.map((_, index) => `Node ${index + 1}`)}
                  onChange={(indices) => changeFallMarkers(torsoBone, indices)}
                  onPreview={(indices) => setFallPreview({ upperNodes: indices })}
                />
              </fieldset>
            )}

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={saveCreature} className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-500">
                Save creature
              </button>
              <button type="button" onClick={() => openDraft(EMPTY_CREATURE)}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                New drawing
              </button>
            </div>
            {notice && <p role={notice.error ? "alert" : "status"} className={`break-words text-sm ${notice.error ? "text-red-700" : "text-emerald-700"}`}>{notice.message}</p>}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="font-semibold">Saved creatures</h2>
            {saved.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">Creatures you save appear here and in the simulator’s Morphology list.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-200">
                {saved.map((creature) => (
                  <li key={creature.id} className="space-y-2 py-3 first:pt-1 last:pb-0">
                    <div>
                      <p className="break-words text-sm font-semibold">{creature.name}</p>
                      <p className="text-xs text-slate-500">{creature.nodes.length} nodes · {creature.bones.length} bones · {creature.muscles.length} muscles</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                      <Link href={`/simulator?creature=${encodeURIComponent(creature.id)}`} className="font-semibold text-indigo-700 hover:underline">
                        Use in simulator
                      </Link>
                      <button type="button" onClick={() => openDraft(creature)} className="font-medium text-slate-700 hover:underline">Edit</button>
                      <button type="button" onClick={() => deleteCreature(creature)} className="text-red-700 hover:underline">Delete</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
