import { DistanceJoint, Circle } from "planck";
import type { Morphology, NodeDef } from "@/types";
import type { PhysBone, PhysCreature, PhysMuscle, PhysNode, SimWorld } from "./types";

/**
 * Build a physical creature from a morphology (pure JSON).
 *
 * - Every node becomes a small dynamic circle body.
 * - Bones become stiff distance joints (near-rigid).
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
  const dy = world.terrain.groundY - lowestBottom + gap;

  const nodes: PhysNode[] = morph.nodes.map((nd, i) => createNode(world, nd, i, dy));
  const bones: PhysBone[] = morph.bones.map((b) => createBone(world, nodes, b.a, b.b));
  const muscles: PhysMuscle[] = morph.muscles.map((m) =>
    createMuscle(world, nodes, m.a, m.b, m.minScale ?? 0.5, m.maxScale ?? 1.3)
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
    angularDamping: 0.1,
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

/** Rigid bone: a high-frequency, critically damped distance joint. */
function createBone(world: SimWorld, nodes: PhysNode[], ai: number, bi: number): PhysBone {
  const a = nodes[ai];
  const b = nodes[bi];
  const restLength = distance(a.body, b.body);
  const joint = world.world.createJoint(
    new DistanceJoint({
      bodyA: a.body,
      bodyB: b.body,
      localAnchorA: { x: 0, y: 0 },
      localAnchorB: { x: 0, y: 0 },
      length: restLength,
      frequencyHz: 30,
      dampingRatio: 1,
      collideConnected: false,
    })
  ) as PhysBone["joint"];
  return { joint, a: ai, b: bi, restLength };
}

/** Muscle: a softer distance joint whose target length changes each step. */
function createMuscle(
  world: SimWorld,
  nodes: PhysNode[],
  ai: number,
  bi: number,
  minScale: number,
  maxScale: number
): PhysMuscle {
  const a = nodes[ai];
  const b = nodes[bi];
  const restLength = distance(a.body, b.body);
  const joint = world.world.createJoint(
    new DistanceJoint({
      bodyA: a.body,
      bodyB: b.body,
      localAnchorA: { x: 0, y: 0 },
      localAnchorB: { x: 0, y: 0 },
      length: restLength,
      frequencyHz: 5,
      dampingRatio: 0.5,
      collideConnected: false,
    })
  ) as PhysMuscle["joint"];
  return { joint, a: ai, b: bi, restLength, min: restLength * minScale, max: restLength * maxScale };
}

function distance(a: { getPosition(): { x: number; y: number } }, b: { getPosition(): { x: number; y: number } }): number {
  const pa = a.getPosition();
  const pb = b.getPosition();
  return Math.hypot(pb.x - pa.x, pb.y - pa.y);
}