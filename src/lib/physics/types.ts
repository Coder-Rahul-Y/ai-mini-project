import type { Body, DistanceJoint, World } from "planck";
import type { Morphology, TerrainConfig } from "@/types";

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

/** A rigid bone: a stiff distance joint that holds two nodes a fixed distance apart. */
export interface PhysBone {
  joint: DistanceJoint;
  a: number; // node index
  b: number;
  restLength: number;
}

/** A muscle: a soft distance joint whose natural length is set each step by the NN. */
export interface PhysMuscle {
  joint: DistanceJoint;
  a: number; // node index
  b: number;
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