"use client";

import { useRef } from "react";
import type { PointerEvent } from "react";
import type { FallMarkers, Morphology, MuscleAnchor, NodeDef } from "../types";
import { anchorPosition, sameAnchor, sameConnection } from "../lib/sim/anchors";
import {
  MAX_CREATURE_LINKS,
  MAX_CREATURE_NODES,
  MIN_MUSCLE_LENGTH,
  MIN_NODE_SPACING,
  getUpperBodyNodes,
  removeCreaturePart,
} from "../lib/sim/customCreatures";

export type DrawingTool = "node" | "bone" | "muscle" | "move" | "erase";

const WIDTH = 720;
const HEIGHT = 420;
const GROUND = 380;
const SCALE = 120;
const toX = (x: number) => WIDTH / 2 + x * SCALE;
const toY = (y: number) => GROUND - y * SCALE;
const snap = (value: number) => Math.round(value * 20) / 20;

interface Props {
  creature: Morphology;
  tool: DrawingTool;
  selected: MuscleAnchor | null;
  fallPreview: FallMarkers | null;
  onSelect: (anchor: MuscleAnchor | null) => void;
  onChange: (creature: Morphology) => void;
  onError: (message: string) => void;
}

export default function CreatureDrawing({ creature, tool, selected, fallPreview, onSelect, onChange, onError }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ index: number; pointerId: number } | null>(null);
  const { nodes, bones, muscles, fallMarkers } = creature;
  const markedNodes = getUpperBodyNodes(fallMarkers);

  function pointAt(event: PointerEvent): NodeDef | null {
    const matrix = svgRef.current?.getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    if (point.x < 0 || point.x > WIDTH || point.y < 0 || point.y > HEIGHT) return null;
    return {
      x: snap(Math.max(-2.8, Math.min(2.8, (point.x - WIDTH / 2) / SCALE))),
      y: snap(Math.max(0, Math.min(3, (GROUND - point.y) / SCALE))),
    };
  }

  function hasRoom(point: NodeDef, except?: number) {
    return nodes.every((node, index) => index === except ||
      Math.hypot(node.x - point.x, node.y - point.y) >= MIN_NODE_SPACING);
  }

  function addNode(event: PointerEvent<SVGSVGElement>) {
    if (tool !== "node" || event.button !== 0) return;
    const point = pointAt(event);
    if (!point) return;
    if (nodes.length === MAX_CREATURE_NODES) return onError(`A creature can have up to ${MAX_CREATURE_NODES} nodes.`);
    if (!hasRoom(point)) return onError("Place this node a little farther from its neighbor.");
    onChange({ ...creature, nodes: [...nodes, point] });
    onSelect(nodes.length);
  }

  function activateAnchor(anchor: MuscleAnchor) {
    if (tool === "erase") {
      onChange(removeCreaturePart(creature, anchor));
      onSelect(null);
      return;
    }
    if ((tool !== "bone" && tool !== "muscle") || selected === null) {
      onSelect(anchor);
      return;
    }
    if (sameAnchor(selected, anchor)) {
      onSelect(null);
      return;
    }
    if (bones.length + muscles.length >= MAX_CREATURE_LINKS) return onError(`Use at most ${MAX_CREATURE_LINKS} connections.`);
    if ([...bones, ...muscles].some((edge) => sameConnection(edge, selected, anchor))) {
      return onError("These points are already connected. Erase that link to replace it.");
    }
    if (tool === "bone") {
      if (typeof selected !== "number" || typeof anchor !== "number") return;
      onChange({ ...creature, bones: [...bones, { a: selected, b: anchor }] });
    } else {
      const start = anchorPosition(selected, nodes, bones);
      const end = anchorPosition(anchor, nodes, bones);
      if (Math.hypot(end.x - start.x, end.y - start.y) < MIN_MUSCLE_LENGTH) {
        return onError("Choose muscle anchors farther apart.");
      }
      onChange({ ...creature, muscles: [...muscles, { a: selected, b: anchor }] });
    }
    onSelect(null);
  }

  function moveNode(event: PointerEvent<SVGSVGElement>) {
    const current = drag.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const point = pointAt(event);
    if (!point || !hasRoom(point, current.index)) return;
    const node = nodes[current.index];
    if (!node || (node.x === point.x && node.y === point.y)) return;
    onChange({ ...creature, nodes: nodes.map((node, i) => i === current.index ? { ...node, ...point } : node) });
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-label="Creature drawing grid"
      className={`block w-full touch-none rounded-xl bg-slate-950 ${tool === "move" ? "cursor-grab" : "cursor-crosshair"}`}
      onPointerDown={addNode}
      onPointerMove={moveNode}
      onLostPointerCapture={() => { drag.current = null; }}
    >
      <defs>
        <pattern id="creature-grid" width="24" height="24" x="0" y={GROUND} patternUnits="userSpaceOnUse">
          <path d="M 24 0 H 0 V 24" fill="none" stroke="#263650" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width={WIDTH} height={HEIGHT} fill="url(#creature-grid)" />
      <path d={`M 0 ${GROUND} H ${WIDTH}`} stroke="#526682" strokeWidth="1" strokeDasharray="5 5" pointerEvents="none" />
      {nodes.length === 0 && (
        <text x={WIDTH / 2} y={HEIGHT / 2} textAnchor="middle" fill="#94a3b8" fontSize="17" pointerEvents="none">
          Select Add node and tap the grid
        </text>
      )}
      {(["bones", "muscles"] as const).map((key) => creature[key].map(({ a, b }, index) => {
        const start = anchorPosition(a, nodes, bones);
        const end = anchorPosition(b, nodes, bones);
        const preview = key === "bones" && fallPreview?.torsoBone === index;
        const marked = key === "bones" && fallMarkers?.torsoBone === index;
        const position = { x1: toX(start.x), y1: toY(start.y), x2: toX(end.x), y2: toY(end.y) };
        return (
          <g key={`${key}-${index}`}>
            <line
              {...position}
              stroke={preview ? "#ef4444" : marked ? "#38bdf8" : key === "bones" ? "#cbd5e1" : "#fb7185"}
              strokeWidth={preview ? 8 : key === "bones" ? 5 : 4}
              strokeDasharray={key === "muscles" ? "8 6" : undefined}
              strokeLinecap="round"
              pointerEvents="none"
            />
            {tool === "erase" && (
              <line {...position} stroke="transparent" strokeWidth="16"
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.stopPropagation();
                  if (key === "bones") activateAnchor({ bone: index });
                  else onChange({ ...creature, muscles: muscles.filter((_, i) => i !== index) });
                }}
              />
            )}
          </g>
        );
      }))}
      {nodes.map((node, index) => (
        <g
          key={index}
          role="button"
          tabIndex={0}
          aria-label={`Node ${index + 1}${markedNodes.includes(index) ? ", upper-body fall marker" : ""}`}
          aria-pressed={selected === index}
          className="cursor-pointer focus:outline-none focus-visible:[&>circle]:stroke-white"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.stopPropagation();
            if (tool === "move") {
              svgRef.current?.setPointerCapture(event.pointerId);
              drag.current = { index, pointerId: event.pointerId };
            }
            activateAnchor(index);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            activateAnchor(index);
          }}
        >
          {(markedNodes.includes(index) || fallPreview?.upperNodes?.includes(index)) && (
            <circle cx={toX(node.x)} cy={toY(node.y)} r={(node.radius ?? 0.12) * SCALE + 5}
              fill="none" stroke={fallPreview?.upperNodes?.includes(index) ? "#ef4444" : "#38bdf8"}
              strokeWidth={fallPreview?.upperNodes?.includes(index) ? 4 : 2} pointerEvents="none"
            />
          )}
          <circle cx={toX(node.x)} cy={toY(node.y)} r={(node.radius ?? 0.12) * SCALE}
            fill={selected === index ? "#fef3c7" : "#fbbf24"}
            stroke={selected === index ? "#38bdf8" : "#f59e0b"} strokeWidth={selected === index ? 4 : 2}
          />
          <text x={toX(node.x)} y={toY(node.y)} fill="#422006" fontSize="12" fontWeight="700"
            textAnchor="middle" dominantBaseline="central" pointerEvents="none">
            {index + 1}
          </text>
        </g>
      ))}
      {tool === "muscle" && bones.map((_, index) => {
        const anchor = { bone: index };
        const point = anchorPosition(anchor, nodes, bones);
        const active = selected !== null && sameAnchor(selected, anchor);
        return (
          <circle
            key={index}
            cx={toX(point.x)}
            cy={toY(point.y)}
            r={9}
            fill={active ? "#fda4af" : "#0f172a"}
            stroke={active ? "#fff1f2" : "#fda4af"}
            strokeWidth="3"
            role="button"
            tabIndex={0}
            aria-label={`Bone ${index + 1} midpoint`}
            aria-pressed={active}
            className="cursor-pointer focus-visible:outline-none focus-visible:stroke-white"
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              activateAnchor(anchor);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              activateAnchor(anchor);
            }}
          />
        );
      })}
    </svg>
  );
}
