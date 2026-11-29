"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { MutableRefObject } from "react";
import type { SceneFrame } from "../../components/SimCanvas";
import { useSimStore } from "../../store/useSimStore";
import ControlPanel from "../../components/ControlPanel";
import GAParamsForm from "../../components/GAParamsForm";
import FitnessChart from "../../components/FitnessChart";
import NetworkView, { NETWORK_REFRESH_SECONDS } from "../../components/NetworkView";
import LineageView from "../../components/LineageView";
import type { DisplayedLineage, GenerationLineage } from "../../components/LineageView";
import { DT, listenForNodeLandings } from "../../lib/physics/world";
import { EvolutionController } from "../../lib/ga/evolution";
import { evaluateFitness } from "../../lib/ga/fitness";
import { createSession, runEpisode } from "../../lib/sim/episode";
import type { EpisodeSession, NetworkSnapshot } from "../../lib/sim/episode";
import { createImpactSound, preloadImpactSound } from "../../lib/sim/impactSound";
import { genomeSize, randomGenome } from "../../lib/nn/genome";
import { networkSpec } from "../../lib/physics/sensors";
import { mulberry32 } from "../../lib/rng";
import { CREATURE_STORAGE_KEY, readSavedCreatures, validateCreature } from "../../lib/sim/customCreatures";
import type { ExportBundle, GAConfig, Morphology } from "../../types";

// Canvas must not run during server rendering.
const SimCanvas = dynamic(
  () => import("../../components/SimCanvas"),
  { ssr: false }
);

interface NetworkSource {
  session: EpisodeSession;
  label: string;
}

/** Build a renderable frame from a live episode session. */
function frameFromSession(session: ReturnType<typeof createSession>): SceneFrame {
  return {
    morphId: session.creature.morph.id,
    nodes: session.creature.nodes.map((n) => ({
      x: n.body.getPosition().x,
      y: n.body.getPosition().y,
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

function evolutionKey({ config, morphology }: ReturnType<typeof useSimStore.getState>): string {
  return JSON.stringify([config.seed, config.hiddenSize, morphology?.id]);
}

export default function SimulatorPage() {
  const frameRef = useRef<SceneFrame | null>(null);
  const controllerRef = useRef<EvolutionController | null>(null);
  const controllerKeyRef = useRef("");
  const pendingGenerationRef = useRef<{
    controller: EvolutionController;
    config: GAConfig;
    result: ReturnType<EvolutionController["previewGeneration"]>;
    evaluating: boolean;
  } | null>(null);
  const replayRef = useRef<{ done: Promise<void>; cancel: () => void } | null>(null);
  const networkSourceRef = useRef<NetworkSource | null>(null);
  const bestLineageRef = useRef<GenerationLineage | null>(null);
  const impactSoundRef = useRef<{ context: AudioContext; play: (speed: number) => void } | null>(null);
  const runToken = useRef(0);
  const [evaluating, setEvaluating] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [networkSample, setNetworkSample] = useState<{ source: NetworkSource; snapshot: NetworkSnapshot } | null>(null);
  const [displayedLineage, setDisplayedLineage] = useState<DisplayedLineage>(null);
  const [savedCreatures, setSavedCreatures] = useState<Morphology[]>([]);

  // ---- lifecycle helpers ------------------------------------------------
  function ensureController(): EvolutionController | null {
    const st = useSimStore.getState();
    if (!st.morphology) return null;
    const key = evolutionKey(st);
    if (!controllerRef.current || controllerKeyRef.current !== key) {
      controllerRef.current?.dispose();
      if (st.generation > 0) st.clearProgress();
      controllerRef.current = new EvolutionController({
        config: st.config,
        morph: st.morphology,
      });
      controllerKeyRef.current = key;
    }
    return controllerRef.current;
  }

  function recordGeneration(res: Awaited<ReturnType<EvolutionController["previewGeneration"]>>) {
    const st = useSimStore.getState();
    const gen = res.generation;
    st.pushStats({ generation: gen, ...res.stats });
    st.setGeneration(gen);
    st.setBestGenome(res.bestGenome, res.stats.best, res.maxSteps);
    const lineage = { generation: gen, controller: res.bestLineage };
    bestLineageRef.current = lineage;
    startPopulationReplay(res.population, res.bestIndex, res.maxSteps, lineage);
  }

  // ---- evolution ---------------------------------------------------------
  async function advanceGeneration(token: number) {
    const controller = ensureController();
    if (!controller) return;
    const { config } = useSimStore.getState();
    if (pendingGenerationRef.current?.controller !== controller || pendingGenerationRef.current.config !== config) {
      const pending = { controller, config, result: controller.previewGeneration(config), evaluating: true };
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
    controller.commitGeneration(result);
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
    networkSourceRef.current = null;
    bestLineageRef.current = null;
  }

  function onReset() {
    stopSimulation();
    setEvaluating(false);
    setNetworkSample(null);
    setDisplayedLineage(null);
    const st = useSimStore.getState();
    st.clearProgress();
    st.setStatus("idle");
  }

  function onEvolve() {
    if (!useSimStore.getState().morphology) return;
    unlockImpactSound();
    onReset();
    evolveLoop();
  }

  function selectMorphology(creature: Morphology) {
    onReset();
    useSimStore.getState().setMorphology(creature);
  }

  function onResume() {
    if (!controllerRef.current || controllerKeyRef.current !== evolutionKey(useSimStore.getState())) return;
    unlockImpactSound();
    evolveLoop();
  }

  function onPause() {
    runToken.current++;
    useSimStore.getState().setStatus("paused");
  }

  // ---- watch mode ----------------------------------------------------------
  function unlockImpactSound() {
    if (!window.AudioContext) return;
    if (!impactSoundRef.current) {
      try {
        const context = new window.AudioContext();
        impactSoundRef.current = { context, play: createImpactSound(context) };
      } catch {
        return;
      }
    }
    const { context } = impactSoundRef.current;
    if (context.state !== "running") void context.resume().catch(() => {});
  }

  function stopWatch() {
    replayRef.current?.cancel();
  }

  function replay(
    step: () => boolean, captureFrame: () => SceneFrame,
    session: EpisodeSession, label: string, lineage: DisplayedLineage,
  ) {
    stopWatch();
    let landingSpeed = 0;
    const removeLandingListener = listenForNodeLandings(
      session.world.world,
      session.creature.nodes,
      (speed) => { landingSpeed = Math.max(landingSpeed, speed); }
    );
    let raf = 0;
    let finish: () => void = () => {};
    const done = new Promise<void>((resolve) => {
      finish = () => {
        cancelAnimationFrame(raf);
        removeLandingListener();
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
        if (landingSpeed > 0) {
          impactSoundRef.current?.play(landingSpeed);
          landingSpeed = 0;
        }
      }
      // Leave the final snapshot on the canvas for a frame before advancing.
      raf = requestAnimationFrame(finished ? finish : tick);
    };
    const source = { session, label };
    if (!networkSourceRef.current) setNetworkSample({ source, snapshot: session.networkSnapshot() });
    networkSourceRef.current = source;
    setDisplayedLineage(lineage);
    replayRef.current = { done, cancel: finish };
    setReplaying(true);
    frameRef.current = captureFrame();
    raf = requestAnimationFrame(tick);
  }

  /** Replay the evaluated generation while the next generation is evaluated. */
  function startPopulationReplay(genomes: number[][], bestIndex: number, maxSteps: number, lineage: GenerationLineage) {
    const { config, morphology } = useSimStore.getState();
    if (!morphology) return;
    const replayConfig = { ...config, maxSteps };
    const sessions = genomes.map((genome) =>
      createSession(morphology, new Float32Array(genome), replayConfig)
    );
    const best = sessions[bestIndex] ?? sessions[0];
    if (!best) return;

    replay(() => {
      let finished = true;
      for (const session of sessions) {
        if (!session.finished && !session.step()) finished = false;
      }
      return finished;
    }, () => frameFromPopulation(sessions, bestIndex), best, `Generation ${lineage.generation} · Best controller`, lineage);
  }

  function watchGenome(genome: Float32Array, label: string, lineage: DisplayedLineage, maxSteps?: number) {
    const st = useSimStore.getState();
    if (!st.morphology) return;
    const config = { ...st.config, maxSteps: maxSteps ?? st.config.maxSteps };
    const session = createSession(st.morphology, genome, config);
    replay(() => session.step(), () => frameFromSession(session), session, label, lineage);
  }

  function onWatchBest() {
    const st = useSimStore.getState();
    if (!st.bestGenome) return;
    unlockImpactSound();
    watchGenome(new Float32Array(st.bestGenome), `Generation ${st.generation} · Best controller`,
      bestLineageRef.current ?? "unavailable", st.bestMaxSteps ?? undefined);
  }

  function onWatchRandom() {
    const st = useSimStore.getState();
    if (!st.morphology) return;
    unlockImpactSound();
    const spec = networkSpec(st.morphology, st.config.hiddenSize);
    const genome = randomGenome(spec, mulberry32((Math.random() * 1e9) | 0));
    watchGenome(genome, "Random controller", "random");
  }

  // ---- export / import ------------------------------------------------
  function onExport() {
    const st = useSimStore.getState();
    if (!st.morphology || !st.bestGenome) {
      alert("Nothing to export yet — evolve a bit first.");
      return;
    }
    const bundle: ExportBundle = {
      app: "neuroevolution-creatures",
      version: 1,
      seed: st.config.seed,
      task: "run",
      terrain: "flat",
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
    unlockImpactSound();
    const token = runToken.current;
    const reader = new FileReader();
    reader.onload = () => {
      const st = useSimStore.getState();
      if (token !== runToken.current || st.status === "running" || replayRef.current || pendingGenerationRef.current?.evaluating) return;
      try {
        const b = JSON.parse(String(reader.result)) as Omit<ExportBundle, "task" | "terrain"> & {
          task?: unknown; terrain?: unknown;
        };
        const creature = b?.morphology;
        const config = { ...st.config, ...(b?.config ?? { seed: b?.seed ?? st.config.seed }) };
        const { hiddenSize, maxSteps } = config;
        if (typeof creature?.id !== "string" || !creature.id.trim() || validateCreature(creature) ||
          !Number.isInteger(hiddenSize) || hiddenSize < 1 || hiddenSize > 40 ||
          !Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 40 / DT ||
          !Array.isArray(b.genome) || b.genome.length !== genomeSize(networkSpec(creature, hiddenSize)) ||
          !b.genome.every((weight) => typeof weight === "number" && Number.isFinite(Math.fround(weight)))) {
          throw new Error("Invalid genome export");
        }
        const genome = new Float32Array(b.genome);
        const fitness = b.task === "run" && b.terrain === "flat" && Number.isFinite(b.fitness)
          ? b.fitness
          : evaluateFitness(runEpisode(creature, genome, config));
        onReset();
        st.setMorphology(creature);
        st.setConfig(config);
        st.setBestGenome(b.genome, fitness, maxSteps);
        st.setGeneration(b.generation ?? 0);
        onPause();
        watchGenome(genome, "Imported controller", "unavailable");
      } catch {
        alert("Could not import that creature and genome.");
      }
    };
    reader.readAsText(file);
  }

  // ---- store-driven reactive values ------------------------------------
  const status = useSimStore((s) => s.status);
  const currentEvolutionKey = useSimStore(evolutionKey);
  const settingsRequireNewRun = !!controllerRef.current && controllerKeyRef.current !== currentEvolutionKey;
  const parametersLocked = status === "running" || evaluating || replaying;
  const generation = useSimStore((s) => s.generation);
  const bestFitness = useSimStore((s) => s.bestFitness);
  const morphology = useSimStore((s) => s.morphology);
  const hiddenSize = useSimStore((s) => s.config.hiddenSize);

  const hasNetworkSample = networkSample !== null;

  useEffect(() => {
    if (!hasNetworkSample) return;
    const timer = window.setInterval(() => {
      const source = networkSourceRef.current;
      if (!source) return;
      setNetworkSample((current) =>
        current?.source === source && current.snapshot.stepCount === source.session.stepCount
          ? current
          : { source, snapshot: source.session.networkSnapshot() }
      );
    }, NETWORK_REFRESH_SECONDS * 1000);
    return () => window.clearInterval(timer);
  }, [hasNetworkSample]);

  useEffect(() => {
    void preloadImpactSound();
    const creatures = readSavedCreatures();
    setSavedCreatures(creatures);
    const id = new URLSearchParams(window.location.search).get("creature");
    const current = useSimStore.getState().morphology;
    const requested = creatures.find((creature) => creature.id === id) ?? (current ? undefined : creatures[0]);
    if (requested && JSON.stringify(requested) !== JSON.stringify(current)) {
      selectMorphology(requested);
    }

    function sync(event: StorageEvent) {
      if (event.key !== CREATURE_STORAGE_KEY && event.key !== null) return;
      const updated = readSavedCreatures();
      setSavedCreatures(updated);
      if (!useSimStore.getState().morphology && updated[0]) selectMorphology(updated[0]);
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  useEffect(() => () => {
    stopSimulation();
    if (impactSoundRef.current) {
      void impactSoundRef.current.context.close().catch(() => {});
      impactSoundRef.current = null;
    }
    const st = useSimStore.getState();
    if (st.status === "running") st.setStatus("paused");
  }, []);

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-4 p-4">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold">Simulator</h1>
          <p className="text-sm text-slate-500">
            Run · Flat ground · <span className="font-medium text-slate-700">{status}</span>
            {generation > 0 && <> · Generation <span className="font-medium">{generation}</span></>}
            {bestFitness > 0 && <> · Best fitness <span className="font-medium">{bestFitness.toFixed(3)}</span></>}
          </p>
        </div>
        <nav className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-sm text-indigo-600" aria-label="Simulator navigation">
          <Link href="/" className="hover:underline">← Landing</Link>
          <Link href="/creatures" className="font-semibold hover:underline">Creature editor</Link>
        </nav>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="min-w-0 space-y-4 md:col-span-2">
          <div className="h-[380px] rounded-xl border border-slate-200 bg-white shadow-sm">
            {morphology ? <SimCanvas morph={morphology} frameRef={frameRef as MutableRefObject<SceneFrame | null>} /> : (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
                <p className="text-sm text-slate-600">Create a creature or import a controller to start running.</p>
                <Link href="/creatures" className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-500">
                  Create a creature
                </Link>
              </div>
            )}
          </div>
          <div className="h-64 rounded-xl border border-slate-200 bg-white py-4 shadow-sm">
            <FitnessChart />
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <ControlPanel
              parametersLocked={parametersLocked}
              canResume={!!controllerRef.current && !settingsRequireNewRun}
              settingsRequireNewRun={settingsRequireNewRun}
              savedCreatures={savedCreatures}
              onSelectMorphology={selectMorphology}
              onEvolve={onEvolve}
              onPause={onPause}
              onResume={onResume}
              onWatchBest={onWatchBest}
              onWatchRandom={onWatchRandom}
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
      {morphology && (
        <>
          <NetworkView morphology={morphology} hiddenSize={hiddenSize}
            snapshot={networkSample?.snapshot} label={networkSample?.source.label} replaying={replaying} />
          <LineageView displayed={displayedLineage} />
        </>
      )}
    </main>
  );
}
