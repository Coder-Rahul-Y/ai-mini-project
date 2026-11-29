import type { FallMarkers, Morphology, MuscleAnchor, MuscleDef, NodeDef } from "../../types";
import { anchorPosition, sameAnchor, sameConnection } from "./anchors";

export const CREATURE_STORAGE_KEY = "neuroevolution.custom-creatures.v1";
export const MAX_CREATURE_NODES = 24;
export const MAX_CREATURE_LINKS = 40;
export const MIN_NODE_SPACING = 0.12;
export const MIN_MUSCLE_LENGTH = 0.05;

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

export function isCustomCreatureId(id: unknown): id is string {
  return typeof id === "string" && /^custom-[a-z0-9-]{1,64}$/.test(id);
}

function isNode(value: unknown): value is NodeDef {
  if (!value || typeof value !== "object") return false;
  const node = value as Partial<NodeDef>;
  return inRange(node.x, -6, 6) && inRange(node.y, -6, 6) &&
    (node.radius === undefined || inRange(node.radius, 0.05, 0.3)) &&
    (node.mass === undefined || inRange(node.mass, 0.2, 5)) &&
    (node.friction === undefined || inRange(node.friction, 0, 1));
}

function isIndex(value: unknown, count: number): value is number {
  return inRange(value, 0, count - 1) && Number.isInteger(value);
}

function isAnchor(value: unknown, nodeCount: number, boneCount: number): value is MuscleAnchor {
  return isIndex(value, nodeCount) || (!!value && typeof value === "object" &&
    isIndex((value as { bone?: unknown }).bone, boneCount));
}

export function getUpperBodyNodes(markers: FallMarkers | undefined): number[] {
  return markers?.upperNodes ?? (markers?.upperNode === undefined ? [] : [markers.upperNode]);
}

export function validateCreature(value: unknown): string | null {
  if (!value || typeof value !== "object") return "The creature data is missing.";
  const { name, nodes, bones, muscles, fallMarkers } = value as Partial<Morphology>;
  if (typeof name !== "string" || !name.trim() || name.length > 60) {
    return "Enter a name of up to 60 characters.";
  }
  if (!Array.isArray(nodes) || nodes.length < 2 || nodes.length > MAX_CREATURE_NODES || !nodes.every(isNode)) {
    return `Use between 2 and ${MAX_CREATURE_NODES} valid body nodes.`;
  }
  if (nodes.some((node, i) => nodes.slice(0, i).some((other) =>
    Math.hypot(node.x - other.x, node.y - other.y) < MIN_NODE_SPACING
  ))) {
    return "Space the body nodes farther apart.";
  }
  if (!Array.isArray(bones) || !Array.isArray(muscles) || muscles.length === 0) {
    return "Add at least one muscle so the controller can move the creature.";
  }
  if (bones.length + muscles.length > MAX_CREATURE_LINKS) return `Use at most ${MAX_CREATURE_LINKS} connections.`;

  const neighbors = nodes.map(() => new Set<number>());
  function connect(a: number, b: number) {
    neighbors[a].add(b);
    neighbors[b].add(a);
  }
  for (const edge of bones) {
    if (!edge || !isIndex(edge.a, nodes.length) || !isIndex(edge.b, nodes.length) ||
      edge.a === edge.b || neighbors[edge.a].has(edge.b)) {
      return "Each connection must join two different nodes, with one connection per pair.";
    }
    connect(edge.a, edge.b);
  }

  if (fallMarkers !== undefined) {
    if (!fallMarkers || typeof fallMarkers !== "object" || Array.isArray(fallMarkers)) {
      return "Choose valid fall markers.";
    }
    const { torsoBone, upperNode, upperNodes } = fallMarkers;
    if (torsoBone !== undefined) {
      if (!isIndex(torsoBone, bones.length)) return "Choose an existing torso bone.";
      const { a, b } = bones[torsoBone];
      if (Math.abs(nodes[b].y - nodes[a].y) <= Math.abs(nodes[b].x - nodes[a].x)) {
        return "Choose a torso bone that starts more vertical than horizontal.";
      }
    }
    if (upperNode !== undefined && !isIndex(upperNode, nodes.length)) {
      return "Choose an existing upper-body node.";
    }
    if (upperNodes !== undefined && (!Array.isArray(upperNodes) || upperNodes.length > nodes.length ||
      !upperNodes.every((index) => isIndex(index, nodes.length)) || new Set(upperNodes).size !== upperNodes.length)) {
      return "Choose different existing nodes as upper-body markers.";
    }
  }

  const links: Pick<MuscleDef, "a" | "b">[] = [...bones];
  for (const muscle of muscles) {
    if (!muscle || !isAnchor(muscle.a, nodes.length, bones.length) ||
      !isAnchor(muscle.b, nodes.length, bones.length) || sameAnchor(muscle.a, muscle.b)) {
      return "Each muscle needs two different anchors on nodes or bone midpoints.";
    }
    const { a, b, minScale = 0.5, maxScale = 1.3 } = muscle;
    if (links.some((edge) => sameConnection(edge, a, b))) {
      return "Use one connection per pair of anchors.";
    }
    const start = anchorPosition(a, nodes, bones);
    const end = anchorPosition(b, nodes, bones);
    if (Math.hypot(end.x - start.x, end.y - start.y) < MIN_MUSCLE_LENGTH) {
      return "Space the muscle anchors farther apart.";
    }
    if (!inRange(minScale, 0.2, 1) || !inRange(maxScale, 1, 2)) {
      return "The muscle contraction or extension is out of range.";
    }
    links.push(muscle);
    // The midpoint is already connected to both nodes by its bone.
    connect(typeof a === "number" ? a : bones[a.bone].a, typeof b === "number" ? b : bones[b.bone].a);
  }

  const reachable = new Set([0]);
  for (const node of reachable) {
    for (const neighbor of neighbors[node]) reachable.add(neighbor);
  }
  return reachable.size === nodes.length ? null : "Connect every node to the same body.";
}

export function isSavedCreature(value: unknown): value is Morphology {
  return !!value && typeof value === "object" &&
    isCustomCreatureId((value as Partial<Morphology>).id) && validateCreature(value) === null;
}

/** Remove a node or bone and reindex the links that survive. */
export function removeCreaturePart(creature: Morphology, part: MuscleAnchor): Morphology {
  const removedNode = typeof part === "number" ? part : null;
  const removedBone = typeof part === "number" ? null : part.bone;
  const nodeIndex = (index: number) => removedNode !== null && index > removedNode ? index - 1 : index;
  const boneIndices = new Map<number, number>();
  const bones: Morphology["bones"] = [];
  creature.bones.forEach(({ a, b }, index) => {
    if (index === removedBone || a === removedNode || b === removedNode) return;
    boneIndices.set(index, bones.length);
    bones.push({ a: nodeIndex(a), b: nodeIndex(b) });
  });
  function reindex(anchor: MuscleAnchor): MuscleAnchor | null {
    if (typeof anchor === "number") return anchor === removedNode ? null : nodeIndex(anchor);
    const bone = boneIndices.get(anchor.bone);
    return bone === undefined ? null : { bone };
  }
  const muscles: Morphology["muscles"] = [];
  for (const muscle of creature.muscles) {
    const a = reindex(muscle.a);
    const b = reindex(muscle.b);
    if (a !== null && b !== null) muscles.push({ ...muscle, a, b });
  }
  const next = { ...creature, nodes: creature.nodes.filter((_, index) => index !== removedNode), bones, muscles };
  if (creature.fallMarkers) {
    const { torsoBone } = creature.fallMarkers;
    const torso = torsoBone === undefined ? undefined : boneIndices.get(torsoBone);
    const upperNodes = getUpperBodyNodes(creature.fallMarkers).filter((index) => index !== removedNode).map(nodeIndex);
    if (torso === undefined && upperNodes.length === 0) delete next.fallMarkers;
    else next.fallMarkers = { torsoBone: torso, upperNodes };
  }
  return next;
}

export function readSavedCreatures(): Morphology[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(CREATURE_STORAGE_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter(isSavedCreature) : [];
  } catch {
    return [];
  }
}

export function writeSavedCreatures(creatures: Morphology[]): void {
  window.localStorage.setItem(CREATURE_STORAGE_KEY, JSON.stringify(creatures));
}
