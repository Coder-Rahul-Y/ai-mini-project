import { DistanceJoint, Circle, RevoluteJoint } from "planck";
import type { Body } from "planck";
import type { BoneDef, Morphology, MuscleAnchor, NodeDef } from "@/types";
import { midpoint } from "../sim/anchors";
import type { PhysBone, PhysCreature, PhysMuscle, PhysNode, SimWorld } from "./types";
import { FLAT_GROUND } from "./world";

/**
 * Build a physical creature from a morphology (pure JSON).
 *
 * - Every node becomes a small dynamic circle body with locked rotation.
 * - Bones use stiff distance joints or pinned rigid bars for midpoint anchors.
 * - Muscles become soft distance joints whose natural length is driven each
 *   step by the neural network (via `DistanceJoint.setLength`).
 *
 * Creature parts are placed in collision group -1 so they never collide with
 * each other, only with terrain.
 */
export function buildCreature(world: SimWorld, morph: Morphology): PhysCreature {
  // Lift the creature so its lowest node rests on the ground surface.
  const lowestBottom = Math.min(
    ...morph.nodes.map((nd) => nd.y - (nd.radius ?? 0.12))
  );
  const gap = 0.02;
  const dy = FLAT_GROUND.top - lowestBottom + gap;

  const nodes: PhysNode[] = morph.nodes.map((nd, i) => createNode(world, nd, i, dy));
  const anchoredBones = new Set<number>();
  for (const { a, b } of morph.muscles) {
    if (typeof a !== "number") anchoredBones.add(a.bone);
    if (typeof b !== "number") anchoredBones.add(b.bone);
  }
  const bones = morph.bones.map((bone, i) => createBone(world, nodes, bone, anchoredBones.has(i)));

  function anchorBody(anchor: MuscleAnchor): Body {
    if (typeof anchor === "number") return nodes[anchor].body;
    const body = bones[anchor.bone].anchorBody;
    if (!body) throw new Error("Missing muscle attachment on bone");
    return body;
  }

  const muscles: PhysMuscle[] = morph.muscles.map((m) =>
    createMuscle(world, anchorBody(m.a), anchorBody(m.b), m.minScale ?? 0.5, m.maxScale ?? 1.3)
  );
  return { morph, nodes, bones, muscles, grounded: world.tracker.grounded };
}

function createNode(world: SimWorld, nd: NodeDef, index: number, dy: number): PhysNode {
  const radius = nd.radius ?? 0.12;
  const physNode: PhysNode = { body: null as never, radius, nodeIndex: index };

  const body = world.world.createDynamicBody({
    position: { x: nd.x, y: nd.y + dy },
    userData: { objectTag: "creature", node: physNode },
    linearDamping: 0,
    fixedRotation: true,
    // NOTE: continuous physics (bullet) is disabled — with a small fixed
    // timestep it is unnecessary and its Time-Of-Impact solver is fragile.
    bullet: false,
  });
  body.createFixture(Circle(radius), {
    density: nd.mass ?? 1.0,
    friction: nd.friction ?? 0.7,
    restitution: 0,
    filterGroupIndex: -1, // creature parts never collide with each other
  });

  physNode.body = body;
  return physNode;
}

function createBone(world: SimWorld, nodes: PhysNode[], bone: BoneDef, supportsMuscle: boolean): PhysBone {
  const a = nodes[bone.a].body;
  const b = nodes[bone.b].body;
  const restLength = distance(a, b);
  if (supportsMuscle) {
    const start = a.getPosition();
    const end = b.getPosition();
    const bar = world.world.createDynamicBody({
      position: midpoint(start, end),
      angle: Math.atan2(end.y - start.y, end.x - start.x),
    });
    // A collisionless bar transmits muscle forces at its center to both pins.
    const mass = (a.getMass() + b.getMass()) * 0.1;
    bar.setMassData({ mass, center: { x: 0, y: 0 }, I: mass * restLength ** 2 / 12 });
    world.world.createJoint(new RevoluteJoint({}, bar, a, start));
    world.world.createJoint(new RevoluteJoint({}, bar, b, end));
    return { ...bone, anchorBody: bar };
  }

  world.world.createJoint(
    new DistanceJoint({
      bodyA: a,
      bodyB: b,
      localAnchorA: { x: 0, y: 0 },
      localAnchorB: { x: 0, y: 0 },
      length: restLength,
      frequencyHz: 30,
      dampingRatio: 1,
      collideConnected: false,
    })
  );
  return bone;
}

/** Muscle: a softer distance joint whose target length changes each step. */
function createMuscle(
  world: SimWorld,
  a: Body,
  b: Body,
  minScale: number,
  maxScale: number
): PhysMuscle {
  const restLength = distance(a, b);
  const joint = new DistanceJoint({
    bodyA: a,
    bodyB: b,
    localAnchorA: { x: 0, y: 0 },
    localAnchorB: { x: 0, y: 0 },
    length: restLength,
    frequencyHz: 5,
    dampingRatio: 0.5,
    collideConnected: false,
  });
  world.world.createJoint(joint);
  return { joint, restLength, min: restLength * minScale, max: restLength * maxScale };
}

function distance(a: { getPosition(): { x: number; y: number } }, b: { getPosition(): { x: number; y: number } }): number {
  const pa = a.getPosition();
  const pb = b.getPosition();
  return Math.hypot(pb.x - pa.x, pb.y - pa.y);
}
