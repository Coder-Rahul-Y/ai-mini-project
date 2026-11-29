import { World, Vec2, Box } from "planck";
import type { Contact } from "planck";
import type { TerrainConfig } from "@/types";
import type { PhysNode, SimWorld, ContactTracker } from "./types";

/**
 * Planck world setup.
 *
 * - Fixed gravity.
 * - Fixed timestep (1/50 s) with fixed solver iterations — the caller decides
 *   these; we only expose them as constants so determinism is easy to hold.
 * - A contact tracker that records which creature nodes are touching terrain.
 */
export const DT = 1 / 50; // fixed physics step (seconds)

/** Fixed solver iterations — determinism relies on these never changing. */
export const PHYSICS = {
  velocityIterations: 8,
  positionIterations: 3,
};

const TERRAIN_TAG = "terrain";

export interface TerrainRect {
  cx: number;
  cy: number;
  hw: number;
  hh: number;
}

/** Build the list of solid rectangles for a terrain config (shared by physics and rendering). */
export function buildRects(config: TerrainConfig): TerrainRect[] {
  const y = config.groundY;
  const rects: TerrainRect[] = [];
  const thickness = 10; // big so the drop stays solid

  const ground = (left: number, right: number, top = y): void => {
    const cy = top - thickness / 2;
    rects.push({ cx: (left + right) / 2, cy, hw: (right - left) / 2, hh: thickness / 2 });
  };

  if (config.kind === "holes") {
    fillSegmentsWithHoles(rects, config, ground);
  } else {
    ground(-config.padLeft, config.padRight);
  }

  // Obstacles: raised blocks sitting on the ground surface.
  if (config.kind === "obstacles" && config.obstacles) {
    for (const o of config.obstacles) {
      rects.push({ cx: o.x, cy: y + o.h / 2, hw: o.w / 2, hh: o.h / 2 });
    }
  }

  // Stairs: ascending steps to the right, starting after the spawn area.
  if (config.kind === "stairs" && config.stairs) {
    const { stepW, stepH, count } = config.stairs;
    let cursor = 1.2; // leave room for the spawn
    for (let i = 1; i <= count; i++) {
      const cx = cursor + stepW / 2;
      rects.push({ cx, cy: y + (i * stepH) / 2, hw: stepW / 2, hh: stepH / 2 });
      cursor += stepW;
    }
  }

  return rects;
}

/** Build a ground split into segments separated by the configured pits. */
function fillSegmentsWithHoles(
  rects: TerrainRect[],
  config: TerrainConfig,
  ground: (left: number, right: number) => void
): void {
  const y = config.groundY;
  const thickness = 10;
  const holes = (config.holes ?? []).slice().sort((a, b) => a.x - b.x);
  let left = -config.padLeft;

  for (const h of holes) {
    const holeLeft = h.x - h.w / 2;
    const holeRight = h.x + h.w / 2;
    if (holeLeft - left > 0.05) {
      const cy = y - thickness / 2;
      rects.push({ cx: (left + holeLeft) / 2, cy, hw: (holeLeft - left) / 2, hh: thickness / 2 });
    }
    left = holeRight;
  }
  // trailing segment
  if (config.padRight - left > 0.05) {
    const cy = y - thickness / 2;
    rects.push({ cx: (left + config.padRight) / 2, cy, hw: (config.padRight - left) / 2, hh: thickness / 2 });
  }
}

/** Create a new world and its static terrain bodies. */
export function createWorld(config: TerrainConfig): SimWorld {
  const world = new World(new Vec2(0, -10));
  world.setAllowSleeping(false);
  // Keep the solver in the simple (non-T.O.I.) path for stability/determinism.
  world.setContinuousPhysics(false);
  world.setSubStepping(false);

  const tracker: ContactTracker = {
    grounded: new Set<PhysNode>(),
    touchCount: new Map<PhysNode, number>(),
  };

  // Build terrain bodies.
  for (const r of buildRects(config)) {
    world.createBody({ type: "static", position: Vec2(r.cx, r.cy), userData: TERRAIN_TAG }).createFixture(
      Box(r.hw, r.hh),
      { friction: 0.9, restitution: 0 }
    );
  }

  wireContactTracker(world, tracker);

  return { world, terrain: config, tracker };
}

/**
 * Register the contact listener that keeps `tracker.grounded` up to date.
 * Creature nodes have userData.objectTag === "creature"; terrain bodies are
 * tagged "terrain". Only those pairs count.
 */
function wireContactTracker(world: World, tracker: ContactTracker): void {
  const isTerrain = (v: unknown): boolean => v === TERRAIN_TAG;
  const isCreature = (v: unknown): v is { objectTag: "creature"; node: PhysNode } =>
    typeof v === "object" && v !== null && (v as { objectTag?: string }).objectTag === "creature";

  const key = (p: PhysNode, on: boolean): void => {
    const cur = tracker.touchCount.get(p) ?? 0;
    tracker.touchCount.set(p, Math.max(0, cur + (on ? 1 : -1)));
    if (tracker.touchCount.get(p) === 0) tracker.grounded.delete(p);
    else tracker.grounded.add(p);
  };

  world.on("begin-contact", (contact) => {
    const a = contact.getFixtureA().getBody().getUserData();
    const b = contact.getFixtureB().getBody().getUserData();
    if (isTerrain(a) && isCreature(b)) key(b.node, true);
    else if (isCreature(a) && isTerrain(b)) key(a.node, true);
  });

  world.on("end-contact", (contact) => {
    const a = contact.getFixtureA().getBody().getUserData();
    const b = contact.getFixtureB().getBody().getUserData();
    if (isTerrain(a) && isCreature(b)) key(b.node, false);
    else if (isCreature(a) && isTerrain(b)) key(a.node, false);
  });
}

export function stepWorld(world: World): void {
  world.step(DT, PHYSICS.velocityIterations, PHYSICS.positionIterations);
}

/** Observe landings during playback without changing the physics or sensor state. */
export function listenForNodeLandings(world: World, nodes: readonly PhysNode[], onLanding: (speed: number) => void) {
  const bodies = new Set(nodes.map(({ body }) => body));
  function onContact(contact: Contact) {
    const a = contact.getFixtureA().getBody();
    const b = contact.getFixtureB().getBody();
    const terrainFirst = a.getUserData() === TERRAIN_TAG;
    if (!terrainFirst && b.getUserData() !== TERRAIN_TAG) return;
    const node = terrainFirst ? b : a;
    if (!bodies.has(node)) return;

    const speed = -node.getLinearVelocity().y;
    if (speed < 0.15) return;
    const surfaceNormal = contact.getWorldManifold(null)?.normal;
    if (surfaceNormal && surfaceNormal.y * (terrainFirst ? 1 : -1) > 0.5) {
      onLanding(speed);
    }
  }
  world.on("begin-contact", onContact);
  return () => world.off("begin-contact", onContact);
}
