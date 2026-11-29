"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { MutableRefObject } from "react";
import type { SceneFrame } from "../../components/SimCanvas";
import { useSimStore } from "../../store/useSimStore";
import ControlPanel from "../../components/ControlPanel";
import GAParamsForm from "../../components/GAParamsForm";
import FitnessChart from "../../components/FitnessChart";
import { terrainConfig } from "../../lib/physics/terrain";
import { DT } from "../../lib/physics/world";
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

function waitForReplayOrSkip(done: Promise<void>): Promise<void> {
  return new Promise((resolve) => {
    const unsubscribe = useSimStore.subscribe(({ finishGenerationReplay }) => {
      if (!finishGenerationReplay) finish();
    });
    function finish() {
      unsubscribe();
      resolve();
    }
    void done.then(finish);
  });
}

export default function SimulatorPage() {
  const frameRef = useRef<SceneFrame | null>(null);
  const controllerRef = useRef<EvolutionController | null>(null);
  const controllerKeyRef = useRef("");
  const pendingGenerationRef = useRef<{
    controller: EvolutionController;
    result: ReturnType<EvolutionController["runGeneration"]>;
    evaluating: boolean;
  } | null>(null);
  const replayRef = useRef<{ done: Promise<void>; cancel: () => void } | null>(null);
  const runToken = useRef(0);
  const [evaluating, setEvaluating] = useState(false);
  const [replaying, setReplaying] = useState(false);

  // ---- lifecycle helpers ------------------------------------------------
  function ensureController(): EvolutionController {
    const st = useSimStore.getState();
    const key = JSON.stringify([st.config, st.morphology.id, st.terrainKind, st.task]);
    if (!controllerRef.current || controllerKeyRef.current !== key) {
      controllerRef.current?.dispose();
      if (st.generation > 0) st.clearProgress();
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

  function recordGeneration(res: Awaited<ReturnType<EvolutionController["runGeneration"]>>) {
    const st = useSimStore.getState();
    const gen = st.generation + 1;
    st.pushStats({ generation: gen, ...res.stats });
    st.setGeneration(gen);
    st.setBestGenome(res.bestGenome, res.stats.best, res.maxSteps);
    startPopulationReplay(res.population, res.bestIndex, res.maxSteps);
  }

  // ---- evolution ---------------------------------------------------------
  async function advanceGeneration(token: number) {
    const controller = ensureController();
    if (pendingGenerationRef.current?.controller !== controller) {
      const { maxSteps } = useSimStore.getState().config;
      const pending = { controller, result: controller.runGeneration(maxSteps), evaluating: true };
      pending.result = pending.result.finally(() => {
        pending.evaluating = false;
        if (pendingGenerationRef.current === pending) setEvaluating(false);
      });
      pendingGenerationRef.current = pending;
      setEvaluating(true);
    }
    let result;
    try {
      result = await pendingGenerationRef.current.result;
    } catch (error) {
      if (token !== runToken.current) return;
      throw error;
    }

    while (token === runToken.current && replayRef.current && useSimStore.getState().finishGenerationReplay) {
      await waitForReplayOrSkip(replayRef.current.done);
    }
    if (token !== runToken.current) return;

    pendingGenerationRef.current = null;
    recordGeneration(result);
  }

  async function evolveLoop() {
    const token = ++runToken.current;
    useSimStore.getState().setStatus("running");
    while (useSimStore.getState().status === "running" && token === runToken.current) {
      await advanceGeneration(token);
      // Inline evaluation needs to yield to the browser even when replay waiting is off.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  function stopSimulation() {
    runToken.current++;
    stopWatch();
    controllerRef.current?.dispose();
    controllerRef.current = null;
    controllerKeyRef.current = "";
    pendingGenerationRef.current = null;
    frameRef.current = null;
  }

  function onReset() {
    stopSimulation();
    setEvaluating(false);
    const st = useSimStore.getState();
    st.clearProgress();
    st.setStatus("idle");
  }

  function onEvolve() {
    onReset();
    evolveLoop();
  }

  function onResume() {
    evolveLoop();
  }

  function onPause() {
    runToken.current++;
    useSimStore.getState().setStatus("paused");
  }

  async function onStep() {
    onPause();
    await advanceGeneration(runToken.current);
  }

  // ---- watch mode ----------------------------------------------------------
  function stopWatch() {
    replayRef.current?.cancel();
  }

  function replay(step: () => boolean, captureFrame: () => SceneFrame) {
    stopWatch();
    let raf = 0;
    let finish: () => void = () => {};
    const done = new Promise<void>((resolve) => {
      finish = () => {
        cancelAnimationFrame(raf);
        replayRef.current = null;
        setReplaying(false);
        resolve();
      };
    });
    const stepMs = DT * 1000;
    let previousTime: number | undefined;
    let accumulatedMs = 0;
    const tick = (time: number) => {
      // Limit catch-up work when the browser stalls or the tab is hidden.
      accumulatedMs += Math.min(time - (previousTime ?? time), 100);
      previousTime = time;
      let finished = false;
      if (accumulatedMs >= stepMs) {
        while (!finished && accumulatedMs >= stepMs) {
          accumulatedMs -= stepMs;
          finished = step();
        }
        frameRef.current = captureFrame();
      }
      // Leave the final snapshot on the canvas for a frame before advancing.
      raf = requestAnimationFrame(finished ? finish : tick);
    };
    replayRef.current = { done, cancel: finish };
    setReplaying(true);
    frameRef.current = captureFrame();
    raf = requestAnimationFrame(tick);
  }

  /** Replay the evaluated generation while the next generation is evaluated. */
  function startPopulationReplay(genomes: number[][], bestIndex: number, maxSteps: number) {
    const st = useSimStore.getState();
    const config = { ...st.config, maxSteps };
    const sessions = genomes.map((genome) =>
      createSession(st.morphology, terrainConfig(st.terrainKind), new Float32Array(genome), config)
    );

    replay(() => {
      let finished = true;
      for (const session of sessions) {
        if (!session.finished && !session.step()) finished = false;
      }
      return finished;
    }, () => frameFromPopulation(sessions, bestIndex));
  }

  function watchGenome(genome: Float32Array, maxSteps?: number) {
    const st = useSimStore.getState();
    const config = { ...st.config, maxSteps: maxSteps ?? st.config.maxSteps };
    const session = createSession(st.morphology, terrainConfig(st.terrainKind), genome, config);
    replay(() => session.step(), () => frameFromSession(session));
  }

  function onWatchBest() {
    const st = useSimStore.getState();
    if (!st.bestGenome) return;
    watchGenome(new Float32Array(st.bestGenome), st.bestMaxSteps ?? undefined);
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
      config: { ...st.config, maxSteps: st.bestMaxSteps ?? st.config.maxSteps },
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
    const token = runToken.current;
    const reader = new FileReader();
    reader.onload = () => {
      const st = useSimStore.getState();
      if (token !== runToken.current || st.status === "running" || replayRef.current || pendingGenerationRef.current?.evaluating) return;
      try {
        const b = JSON.parse(String(reader.result)) as ExportBundle;
        if (!b?.morphology?.id || !Array.isArray(b.genome)) throw new Error("Invalid genome export");
        onReset();
        st.setMorphology(b.morphology.id);
        st.setTerrain(b.terrain as TerrainKind);
        st.setTask(b.task as Task);
        st.setConfig((b.config ?? { seed: b.seed }) as Partial<GAConfig>);
        st.setBestGenome(b.genome, b.fitness, b.config?.maxSteps);
        st.setGeneration(b.generation ?? 0);
        onPause();
        watchGenome(new Float32Array(b.genome));
      } catch {
        alert("Could not parse that JSON file.");
      }
    };
    reader.readAsText(file);
  }

  // ---- store-driven reactive values ------------------------------------
  const status = useSimStore((s) => s.status);
  const parametersLocked = status === "running" || evaluating || replaying;
  const generation = useSimStore((s) => s.generation);
  const bestFitness = useSimStore((s) => s.bestFitness);
  const terrainKind = useSimStore((s) => s.terrainKind);
  const morphology = useSimStore((s) => s.morphology);

  const terrain = terrainConfig(terrainKind);

  useEffect(() => () => {
    stopSimulation();
    const st = useSimStore.getState();
    if (st.status === "running") st.setStatus("paused");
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
        <div className="min-w-0 space-y-4 md:col-span-2">
          <div className="h-[380px] rounded-xl border border-slate-200 bg-white shadow-sm">
            <SimCanvas terrain={terrain} morph={morphology} frameRef={frameRef as MutableRefObject<SceneFrame | null>} />
          </div>
          <div className="h-64 rounded-xl border border-slate-200 bg-white py-4 shadow-sm">
            <FitnessChart />
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <ControlPanel
              parametersLocked={parametersLocked}
              onEvolve={onEvolve}
              onPause={onPause}
              onResume={onResume}
              onWatchBest={onWatchBest}
              onWatchRandom={onWatchRandom}
              onStep={onStep}
              onReset={onReset}
              onExport={onExport}
              onImport={onImport}
            />
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <GAParamsForm parametersLocked={parametersLocked} />
          </div>
        </div>
      </div>
    </main>
  );
}
