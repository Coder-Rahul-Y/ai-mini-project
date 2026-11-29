import { World, Vec2, Box } from "planck";
import type { Contact } from "planck";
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

// Share the ground bounds in metres with the canvas renderer.
export const FLAT_GROUND = { left: -6, right: 1_000, top: 0, thickness: 10 } as const;

/** Create a new world with one flat collision surface. */
export function createWorld(): SimWorld {
  const world = new World(new Vec2(0, -10));
  world.setAllowSleeping(false);
  // Keep the solver in the simple (non-T.O.I.) path for stability/determinism.
  world.setContinuousPhysics(false);
  world.setSubStepping(false);

  const tracker: ContactTracker = {
    grounded: new Set<PhysNode>(),
    touchCount: new Map<PhysNode, number>(),
  };

  const { left, right, top, thickness } = FLAT_GROUND;
  const position = Vec2((left + right) / 2, top - thickness / 2);
  world.createBody({ type: "static", position, userData: TERRAIN_TAG }).createFixture(
    Box((right - left) / 2, thickness / 2),
    { friction: 0.9, restitution: 0 }
  );

  wireContactTracker(world, tracker);

  return { world, tracker };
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
