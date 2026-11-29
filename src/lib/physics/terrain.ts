import type { TerrainConfig, TerrainKind } from "@/types";

// The longest selectable episode stops after roughly 800 m of forward travel.
const RUNWAY_END = 1_000;

/**
 * Named terrain presets so the UI can offer a dropdown and experiments can
 * compare behaviour on each. All share the same ground height and spawn point
 * (x = 0 sits on the groundY surface).
 */
export const TERRAIN_PRESETS: Record<TerrainKind, TerrainConfig> = {
  flat: {
    kind: "flat",
    groundY: 0,
    padLeft: 6,
    padRight: RUNWAY_END,
  },
  obstacles: {
    kind: "obstacles",
    groundY: 0,
    padLeft: 6,
    padRight: RUNWAY_END,
    obstacles: [
      { x: 6, w: 0.8, h: 0.5 },
      { x: 10, w: 1.0, h: 0.7 },
      { x: 14.5, w: 0.4, h: 0.9 },
      { x: 19, w: 1.2, h: 0.6 },
      { x: 24, w: 0.6, h: 1.1 },
    ],
  },
  holes: {
    kind: "holes",
    groundY: 0,
    padLeft: 6,
    padRight: RUNWAY_END,
    holes: [
      { x: 8, w: 1.4 },
      { x: 14, w: 2.0 },
      { x: 21, w: 1.2 },
      { x: 27, w: 1.8 },
    ],
  },
  stairs: {
    kind: "stairs",
    groundY: 0,
    padLeft: 6,
    padRight: RUNWAY_END,
    stairs: { stepW: 2.5, stepH: 0.5, count: 6 },
  },
};

export function terrainConfig(kind: TerrainKind): TerrainConfig {
  return TERRAIN_PRESETS[kind];
}

export function groundTop(config: TerrainConfig): number {
  return config.groundY;
}
