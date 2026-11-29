import type { Body, DistanceJoint, World } from "planck";
import type { BoneDef, Morphology, TerrainConfig } from "@/types";

/**
 * Runtime physics objects. These wrap the planck handles so the rest of the
 * code never has to import planck types directly (keeps the NN/GA layers clean).
 */

export interface PhysNode {
  /** Planck dynamic body for this node. */
  body: Body;
  radius: number;
  nodeIndex: number;
}

/** Interface for the parts of a node body that the physics layer reads. */
export type BodyLike = Pick<Body, "getPosition" | "getAngle" | "getLinearVelocity">

export interface PhysBone extends BoneDef {
  /** Rigid bone body used when a muscle needs a midpoint anchor. */
  anchorBody?: Body;
}

/** A muscle: a soft distance joint whose natural length is set each step by the NN. */
export interface PhysMuscle {
  joint: DistanceJoint;
  restLength: number;
  min: number; // absolute length at minimum contraction
  max: number; // absolute length at maximum stretch
}

export interface PhysCreature {
  morph: Morphology;
  nodes: PhysNode[];
  bones: PhysBone[];
  muscles: PhysMuscle[];
  /** Set of creature bodies currently touching terrain (maintained by contact listener). */
  grounded: Set<PhysNode>;
}

export interface ContactTracker {
  grounded: Set<PhysNode>;
  touchCount: Map<PhysNode, number>;
}

export interface SimWorld {
  world: World;
  terrain: TerrainConfig;
  tracker: ContactTracker;
}
