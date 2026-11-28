"use client";
import { useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import type { MutableRefObject } from "react";
import type { SceneFrame } from "../../components/SimCanvas";
import { useSimStore } from "../../store/useSimStore";
import ControlPanel from "../../components/ControlPanel";
import GAParamsForm from "../../components/GAParamsForm";
import FitnessChart from "../../components/FitnessChart";
import { terrainConfig } from "../../lib/physics/terrain";
import { EvolutionController } from "../../lib/ga/evolution";
import { createSession } from "../../lib/sim/episode";
import { randomGenome } from "../../lib/nn/genome";
import { networkSpec } from "../../lib/physics/sensors";
import { mulberry32 } from "../../lib/rng";
import type { ExportBundle, GAConfig, Task, TerrainKind } from "../../types";

// Canvas must not run during server rendering.
const SimCanvas = dynamic(
  () => import("../../components/SimCanvas"),
  { ssr: false }
);

/** Build a renderable frame from a live episode session. */
function frameFromSession(session: ReturnType<typeof createSession>): SceneFrame {
  return {
    morphId: session.creature.morph.id,
    nodes: session.creature.nodes.map((n) => ({
      x: n.body.getPosition().x,
      y: n.body.getPosition().y,
      angle: n.body.getAngle(),
      radius: n.radius,
    })),
  };
}

function frameFromPopulation(
  sessions: ReturnType<typeof createSession>[],
  bestIndex: number
): SceneFrame {
  const creatures = sessions.map((session, index) => ({
    nodes: frameFromSession(session).nodes,
    highlighted: index === bestIndex,
  }));
  return {
    morphId: sessions[0]?.creature.morph.id ?? "",
    nodes: creatures[bestIndex]?.nodes ?? creatures[0]?.nodes ?? [],
    creatures,
  };
}

export default function SimulatorPage() {
  const frameRef = useRef<SceneFrame | null>(null);
  const controllerRef = useRef<EvolutionController | null>(null);
  const controllerKeyRef = useRef("");
  const sessionRef = useRef<ReturnType<typeof createSession> | null>(null);
  const populationRef = useRef<ReturnType<typeof createSession>[]>([]);
  const rafRef = useRef(0);
  const runToken = useRef(0);

  // ---- lifecycle helpers ------------------------------------------------
  function ensureController(): EvolutionController {
    const st = useSimStore.getState();
    const key = JSON.stringify([st.config.seed, st.morphology.id, st.terrainKind, st.task, st.config.hiddenSize]);
    if (!controllerRef.current || controllerKeyRef.current !== key) {
      controllerRef.current?.dispose();
      controllerRef.current = new EvolutionController({
        config: st.config,
        morph: st.morphology,
        terrain: terrainConfig(st.terrainKind),
        task: st.task,
      });
      controllerKeyRef.current = key;
    }
    return controllerRef.current;
  }

  function recordGeneration(res: {
    stats: { best: number; avg: number; worst: number };
    bestGenome: number[];
    population: number[][];
    bestIndex: number;
  }) {
    const st = useSimStore.getState();
    const gen = st.generation + 1;
    st.pushStats({ generation: gen, ...res.stats });
    st.setGeneration(gen);
    st.setBestGenome(res.bestGenome, res.stats.best);
    startPopulationReplay(res.population, res.bestIndex);
  }

  // ---- evolution ---------------------------------------------------------
  async function evolveLoop() {
    const token = ++runToken.current;
    useSimStore.getState().setStatus("running");
    while (useSimStore.getState().status === "running" && token === runToken.current) {
      const ctrl = ensureController();
      const res = await ctrl.runGeneration();
      if (token !== runToken.current) break;
      recordGeneration(res);
      await new Promise((r) => setTimeout(r, 0)); // keep UI responsive
    }
  }

  function onEvolve() {
    stopWatch();
    controllerRef.current?.dispose();
    controllerRef.current = null;
    controllerKeyRef.current = "";
    useSimStore.getState().reset();
    evolveLoop();
  }

  function onResume() {
    stopWatch();
    evolveLoop();
  }

  function onPause() {
    runToken.current++;
    useSimStore.getState().setStatus("paused");
  }

  async function onStep() {
    stopWatch();
    useSimStore.getState().setStatus("paused");
    const ctrl = ensureController();
    const res = await ctrl.runGeneration();
    recordGeneration(res);
  }

  // ---- watch mode ----------------------------------------------------------
  function stopWatch() {
    cancelAnimationFrame(rafRef.current);
    sessionRef.current = null;
    populationRef.current = [];
  }

  /** Replay the evaluated generation while the next generation is evaluated. */
  function startPopulationReplay(genomes: number[][], bestIndex: number) {
    const st = useSimStore.getState();
    populationRef.current = genomes.map((genome) =>
      createSession(st.morphology, terrainConfig(st.terrainKind), new Float32Array(genome), st.config)
    );

    const tick = () => {
      const sessions = populationRef.current;
      if (!sessions.length) return;
      let active = false;
      for (const session of sessions) {
        if (!session.finished) {
          session.step();
          active = true;
        }
      }
      frameRef.current = frameFromPopulation(sessions, bestIndex);
      if (active) rafRef.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
  }

  function watchGenome(genome: Float32Array) {
    stopWatch();
    const st = useSimStore.getState();
    const session = createSession(st.morphology, terrainConfig(st.terrainKind), genome, st.config);
    sessionRef.current = session;

    const tick = () => {
      if (!sessionRef.current) return;
      const finished = sessionRef.current.step();
      frameRef.current = frameFromSession(sessionRef.current);
      if (!finished) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  function onWatchBest() {
    const st = useSimStore.getState();
    if (!st.bestGenome) return;
    watchGenome(new Float32Array(st.bestGenome));
  }

  function onWatchRandom() {
    const st = useSimStore.getState();
    const spec = networkSpec(st.morphology, st.config.hiddenSize);
    const genome = randomGenome(spec, mulberry32((Math.random() * 1e9) | 0));
    watchGenome(genome);
  }

  // ---- export / import ------------------------------------------------
  function onExport() {
    const st = useSimStore.getState();
    if (!st.bestGenome) {
      alert("Nothing to export yet — evolve a bit first.");
      return;
    }
    const bundle: ExportBundle = {
      app: "neuroevolution-creatures",
      version: 1,
      seed: st.config.seed,
      task: st.task,
      terrain: st.terrainKind,
      morphology: st.morphology,
      genome: st.bestGenome,
      fitness: st.bestFitness,
      generation: st.generation,
      config: st.config,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `best-creature-gen${st.generation}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function onImport(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const b = JSON.parse(String(reader.result)) as ExportBundle;
        const st = useSimStore.getState();
        st.setMorphology(b.morphology.id);
        st.setTerrain(b.terrain as TerrainKind);
        st.setTask(b.task as Task);
        st.setConfig((b.config ?? { seed: b.seed }) as Partial<GAConfig>);
        st.setBestGenome(b.genome, b.fitness);
        st.setGeneration(b.generation ?? 0);
        st.setStatus("paused");
        watchGenome(new Float32Array(b.genome));
      } catch {
        alert("Could not parse that JSON file.");
      }
    };
    reader.readAsText(file);
  }

  // ---- store-driven reactive values ------------------------------------
  const status = useSimStore((s) => s.status);
  const generation = useSimStore((s) => s.generation);
  const bestFitness = useSimStore((s) => s.bestFitness);
  const terrainKind = useSimStore((s) => s.terrainKind);
  const morphology = useSimStore((s) => s.morphology);

  const terrain = terrainConfig(terrainKind);

  useEffect(() => () => {
    controllerRef.current?.dispose();
    cancelAnimationFrame(rafRef.current);
  }, []);

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-4 p-4">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold">Simulator</h1>
          <p className="text-sm text-slate-500">
            Status <span className="font-medium text-slate-700">{status}</span>
            {generation > 0 && <> · Generation <span className="font-medium">{generation}</span></>}
            {bestFitness > 0 && <> · Best fitness <span className="font-medium">{bestFitness.toFixed(3)}</span></>}
          </p>
        </div>
        <a href="/" className="text-sm text-indigo-600 hover:underline">← Landing</a>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="md:col-span-2">
          <div className="h-[380px] rounded-xl border border-slate-200 bg-white shadow-sm">
            <SimCanvas terrain={terrain} morph={morphology} frameRef={frameRef as MutableRefObject<SceneFrame | null>} />
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <ControlPanel
              onEvolve={onEvolve}
              onPause={onPause}
              onResume={onResume}
              onWatchBest={onWatchBest}
              onWatchRandom={onWatchRandom}
              onStep={onStep}
              onExport={onExport}
              onImport={onImport}
            />
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <GAParamsForm />
          </div>
        </div>
      </div>

      <div className="h-64 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <FitnessChart />
      </div>
    </main>
  );
}
