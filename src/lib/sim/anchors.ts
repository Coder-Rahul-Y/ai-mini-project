import type { BoneDef, MuscleAnchor, MuscleDef, Vec2Like } from "../../types";

export function sameAnchor(a: MuscleAnchor, b: MuscleAnchor): boolean {
  if (typeof a === "number" || typeof b === "number") return a === b;
  return a.bone === b.bone;
}

export function sameConnection(edge: Pick<MuscleDef, "a" | "b">, a: MuscleAnchor, b: MuscleAnchor): boolean {
  return (sameAnchor(edge.a, a) && sameAnchor(edge.b, b)) ||
    (sameAnchor(edge.a, b) && sameAnchor(edge.b, a));
}

export function midpoint(a: Vec2Like, b: Vec2Like): Vec2Like {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function anchorPosition(anchor: MuscleAnchor, nodes: readonly Vec2Like[], bones: readonly BoneDef[]): Vec2Like {
  if (typeof anchor === "number") return nodes[anchor];
  const { a, b } = bones[anchor.bone];
  return midpoint(nodes[a], nodes[b]);
}
