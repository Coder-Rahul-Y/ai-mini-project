"use client";
import { create } from "zustand";
import type { FitnessStats, GAConfig, Genome, Morphology, Task, TerrainKind } from "../types";
import { DEFAULT_MORPHOLOGY_ID, getMorphology } from "../lib/sim/morphologies";

export type RunStatus = "idle" | "running" | "paused" | "finished";

export const DEFAULT_CONFIG: GAConfig = {
  populationSize: 100,
  mutationRate: 0.05,
  mutationSigma: 0.1,
  crossoverProb: 0.7,
  eliteCount: 5,
  tournamentSize: 3,
  hiddenSize: 8,
  maxSteps: 600,
  seed: 1,
};

interface SimState {
  // run state
  status: RunStatus;
  generation: number;
  history: FitnessStats[];
  bestGenome: number[] | null;
  bestFitness: number;
  bestMaxSteps: number | null;
  finishGenerationReplay: boolean;

  // scenario config
  task: Task;
  terrainKind: TerrainKind;
  morphology: Morphology;
  config: GAConfig;

  // actions
  setStatus: (s: RunStatus) => void;
  setGeneration: (g: number) => void;
  pushStats: (s: FitnessStats) => void;
  setBestGenome: (g: number[] | null, fitness?: number, maxSteps?: number) => void;
  setFinishGenerationReplay: (enabled: boolean) => void;
  setTask: (t: Task) => void;
  setTerrain: (t: TerrainKind) => void;
  setMorphology: (morphology: Morphology) => void;
  setConfig: (patch: Partial<GAConfig>) => void;
  clearProgress: () => void;
}

export const useSimStore = create<SimState>((set) => ({
  status: "idle",
  generation: 0,
  history: [],
  bestGenome: null,
  bestFitness: 0,
  bestMaxSteps: null,
  finishGenerationReplay: true,

  task: "run",
  terrainKind: "flat",
  morphology: getMorphology(DEFAULT_MORPHOLOGY_ID),
  config: DEFAULT_CONFIG,

  setStatus: (status) => set({ status }),
  setGeneration: (generation) => set({ generation }),
  pushStats: (s) => set((st) => ({ history: [...st.history, s] })),
  setBestGenome: (bestGenome, fitness, maxSteps) =>
    set((st) => ({
      bestGenome,
      bestFitness: fitness ?? st.bestFitness,
      bestMaxSteps: bestGenome ? maxSteps ?? st.config.maxSteps : null,
    })),
  setFinishGenerationReplay: (finishGenerationReplay) => set({ finishGenerationReplay }),
  setTask: (task) => set({ task }),
  setTerrain: (terrainKind) => set({ terrainKind }),
  setMorphology: (morphology) => set({ morphology }),
  setConfig: (patch) => set((st) => ({ config: { ...st.config, ...patch } })),
  clearProgress: () =>
    set({
      generation: 0,
      history: [],
      bestGenome: null,
      bestFitness: 0,
      bestMaxSteps: null,
    }),
}));

export function genomeFromBest(store: SimState): Genome | null {
  if (!store.bestGenome) return null;
  return new Float32Array(store.bestGenome);
}
