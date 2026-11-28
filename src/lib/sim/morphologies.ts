import type { Morphology } from "../../types";

/**
 * Predefined creature body plans (pure JSON data). Morphologies are just
 * nodes + bones + muscles; the physics layer turns them into planck bodies and
 * joints. Keep the first ones small so early generations evaluate fast.
 */
export const MORPHOLOGIES: Morphology[] = [
  {
    id: "jamper",
    name: "Jamper (2 nodes, 1 muscle)",
    nodes: [
      { x: 0, y: 0, radius: 0.14, mass: 1 },
      { x: 0.3, y: 0, radius: 0.14, mass: 1 },
    ],
    bones: [], // held together purely by the muscle
    muscles: [{ a: 0, b: 1, minScale: 0.6, maxScale: 1.6 }],
  },
  {
    id: "walker",
    name: "Walker (3 nodes, 1 muscle)",
    nodes: [
      { x: 0, y: 0, radius: 0.13, mass: 1 },
      { x: 0.3, y: 0, radius: 0.13, mass: 1 },
      { x: 0.15, y: 0.28, radius: 0.15, mass: 1.2 },
    ],
    bones: [
      { a: 0, b: 2 },
      { a: 1, b: 2 },
    ],
    muscles: [{ a: 0, b: 1, minScale: 0.5, maxScale: 1.5 }],
  },
  {
    id: "bug",
    name: "Bug (4 nodes, 2 muscles)",
    nodes: [
      { x: 0, y: 0, radius: 0.14, mass: 1 },
      { x: 0.4, y: 0, radius: 0.14, mass: 1 },
      { x: 0, y: 0.3, radius: 0.12, mass: 0.8 },
      { x: 0.4, y: 0.3, radius: 0.12, mass: 0.8 },
    ],
    bones: [
      { a: 0, b: 1 }, // rigid spine
    ],
    muscles: [
      { a: 1, b: 2, minScale: 0.6, maxScale: 1.6 },
      { a: 0, b: 3, minScale: 0.6, maxScale: 1.6 },
    ],
  },
  {
    id: "snake",
    name: "Snake (5 nodes, 4 muscles)",
    nodes: [
      { x: 0, y: 0, radius: 0.12, mass: 1 },
      { x: 0.26, y: 0, radius: 0.12, mass: 1 },
      { x: 0.52, y: 0, radius: 0.12, mass: 1 },
      { x: 0.78, y: 0, radius: 0.12, mass: 1 },
      { x: 1.04, y: 0, radius: 0.12, mass: 1 },
    ],
    bones: [], // only muscles connect segments
    muscles: [
      { a: 0, b: 1, minScale: 0.6, maxScale: 1.5 },
      { a: 1, b: 2, minScale: 0.6, maxScale: 1.5 },
      { a: 2, b: 3, minScale: 0.6, maxScale: 1.5 },
      { a: 3, b: 4, minScale: 0.6, maxScale: 1.5 },
    ],
  },
  {
    id: "tipper",
    name: "Tipper (3 nodes, 1 muscle)",
    // Friction asymmetry: heavy rear node grips (0.95), light front foot glides
    // (0.15). Contracting the diagonal muscle tips the centre of mass forward,
    // so the creature "clicks" along the ground — reliable forward translation.
    nodes: [
      { x: 0, y: 0, radius: 0.15, mass: 1.5, friction: 0.95 },
      { x: 0.45, y: 0, radius: 0.11, mass: 0.6, friction: 0.15 },
      { x: 0.1, y: 0.3, radius: 0.12, mass: 0.9, friction: 0.8 },
    ],
    bones: [{ a: 0, b: 2 }],
    muscles: [{ a: 2, b: 1, minScale: 0.4, maxScale: 1.8 }],
  },
  {
    id: "crawler",
    name: "Crawler (3 nodes, 1 muscle)",
    nodes: [
      { x: 0, y: 0, radius: 0.14, mass: 1.2, friction: 0.95 },
      { x: 0.4, y: 0, radius: 0.13, mass: 0.9, friction: 0.15 },
      { x: 0.2, y: 0.24, radius: 0.13, mass: 0.8, friction: 0.8 },
    ],
    bones: [
      { a: 0, b: 2 },
      { a: 1, b: 2 },
    ],
    muscles: [{ a: 0, b: 1, minScale: 0.5, maxScale: 1.7 }],
  },
];

export function getMorphology(id: string): Morphology {
  return MORPHOLOGIES.find((m) => m.id === id) ?? MORPHOLOGIES[0];
}

export const DEFAULT_MORPHOLOGY_ID = "tipper";

/** Morphology ids shown in the UI dropdown. */
export const MORPHOLOGY_IDS = MORPHOLOGIES.map((m) => m.id);