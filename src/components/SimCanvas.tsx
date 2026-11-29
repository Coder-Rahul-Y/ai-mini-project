"use client";
import { useEffect, useRef } from "react";
import type { MutableRefObject } from "react";
import type { Morphology, TerrainConfig } from "../types";
import { buildRects } from "../lib/physics/world";
import { anchorPosition } from "../lib/sim/anchors";

interface NodePoint {
  x: number;
  y: number;
  radius: number;
}

/** A single renderable snapshot of the world (in metres). */
export interface SceneFrame {
  nodes: NodePoint[];
  /** Additional live organisms shown behind the highlighted organism. */
  creatures?: Array<{
    nodes: NodePoint[];
    highlighted?: boolean;
  }>;
  /** Which morphology this frame was captured from (for staleness checks). */
  morphId: string;
}

interface Props {
  terrain: TerrainConfig;
  morph: Morphology;
  /** The latest frame; the page updates this each step and we redraw on rAF. */
  frameRef: MutableRefObject<SceneFrame | null>;
}

/** Pixels per metre — crank up for small creatures. */
const SCALE = 70;
const TREE_SPACING = 2.6;
const TREE_PARALLAX = 0.8;
const TREE_HEIGHTS = [1.35, 1.8, 1.55, 2.1, 1.45, 1.7];
const TREE_GREENS = ["#79a691", "#6b9a84", "#85ad98"];

/** Draw the visible section of a row of trees anchored in world space. */
function drawTrees(ctx: CanvasRenderingContext2D, width: number, groundY: number, camX: number): void {
  const backgroundX = camX * TREE_PARALLAX;
  const halfView = width / (2 * SCALE);
  const first = Math.floor((backgroundX - halfView) / TREE_SPACING);
  const last = Math.ceil((backgroundX + halfView) / TREE_SPACING);

  for (let index = first; index <= last; index++) {
    const variant = ((index % TREE_HEIGHTS.length) + TREE_HEIGHTS.length) % TREE_HEIGHTS.length;
    const x = width / 2 + (index * TREE_SPACING - backgroundX) * SCALE;
    const treeHeight = TREE_HEIGHTS[variant] * SCALE;
    const canopyWidth = treeHeight * 0.29;
    const trunkWidth = treeHeight * 0.065;

    ctx.fillStyle = "#948772";
    ctx.fillRect(x - trunkWidth / 2, groundY - treeHeight * 0.38, trunkWidth, treeHeight * 0.38);

    ctx.fillStyle = TREE_GREENS[variant % TREE_GREENS.length];
    ctx.beginPath();
    ctx.moveTo(x, groundY - treeHeight);
    ctx.lineTo(x + canopyWidth * 0.66, groundY - treeHeight * 0.65);
    ctx.lineTo(x + canopyWidth * 0.37, groundY - treeHeight * 0.65);
    ctx.lineTo(x + canopyWidth, groundY - treeHeight * 0.24);
    ctx.lineTo(x - canopyWidth, groundY - treeHeight * 0.24);
    ctx.lineTo(x - canopyWidth * 0.37, groundY - treeHeight * 0.65);
    ctx.lineTo(x - canopyWidth * 0.66, groundY - treeHeight * 0.65);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Positions the nodes of a morphology in their resting pose on the ground
 * surface (same spawn math as the physics builder in creature.ts), so the
 * selected organism is visible even before any simulation runs.
 */
function restingPreview(morph: Morphology, groundY: number): NodePoint[] {
  const lowestBottom = Math.min(...morph.nodes.map((n) => n.y - (n.radius ?? 0.12)));
  const dy = groundY - lowestBottom + 0.02;
  return morph.nodes.map((n) => ({
    x: n.x,
    y: n.y + dy,
    radius: n.radius ?? 0.12,
  }));
}

/**
 * Canvas renderer. Draws the terrain and the creature each animation frame by
 * reading from `frameRef`, so updating the ref does not trigger React renders.
 */
export default function SimCanvas({ terrain, morph, frameRef }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;

    const resize = (): void => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const terrainRects = buildRects(terrain);

    const draw = (): void => {
      const width = canvas.getBoundingClientRect().width;
      const height = canvas.getBoundingClientRect().height;
      const originYpx = height * 0.82;

      // Background.
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, "#cfe8fb");
      grad.addColorStop(0.7, "#eef7ff");
      grad.addColorStop(1, "#e2edf1");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // A live frame is only trusted when it belongs to the currently selected
      // morphology; otherwise we show a resting preview of the selected one.
      const frame = frameRef.current;
      const livePopulation = frame && frame.morphId === morph.id ? frame.creatures : null;
      // Population frames store the highlighted organism in frame.nodes.
      const nodes = (frame && frame.morphId === morph.id ? frame.nodes : null) ??
        restingPreview(morph, terrain.groundY);
      const camX = nodes.length ? nodes.reduce((s, n) => s + n.x, 0) / nodes.length : 1.5;

      const toX = (x: number): number => width / 2 + (x - camX) * SCALE;
      const toY = (y: number): number => originYpx - (y - terrain.groundY) * SCALE;

      drawTrees(ctx, width, originYpx, camX);

      // Draw the same solids as the physics engine, starting at their top edges.
      ctx.fillStyle = "#5b4636";
      ctx.strokeStyle = "#3f6f2f";
      ctx.lineWidth = 2;
      for (const r of terrainRects) {
        const left = Math.max(0, toX(r.cx - r.hw));
        const right = Math.min(width, toX(r.cx + r.hw));
        if (left >= right) continue;
        const top = toY(r.cy + r.hh);
        const h = r.hh * 2 * SCALE;
        ctx.fillRect(left, top, right - left, h);
        if (r.cy + r.hh === terrain.groundY) {
          ctx.beginPath();
          ctx.moveTo(left, top);
          ctx.lineTo(right, top);
          ctx.stroke();
        }
      }

      if (livePopulation?.length) {
        // Draw ordinary organisms first, then the highlighted one on top.
        for (const creature of livePopulation) {
          if (!creature.highlighted) drawCreature(ctx, morph, creature.nodes, toX, toY, 0.22);
        }
        for (const creature of livePopulation) {
          if (creature.highlighted) drawCreature(ctx, morph, creature.nodes, toX, toY, 1);
        }
      } else {
        drawCreature(ctx, morph, nodes, toX, toY, 1);
      }
    };

    /** Render bones, muscles and node circles for a set of world-space nodes. */
    const drawCreature = (
      c: CanvasRenderingContext2D,
      m: Morphology,
      pts: NodePoint[],
      toX: (x: number) => number,
      toY: (y: number) => number,
      opacity: number
    ): void => {
      c.save();
      c.globalAlpha = opacity;
      // Bones (rigid).
      c.strokeStyle = "#222";
      c.lineWidth = 4;
      for (const b of m.bones) {
        const a = pts[b.a];
        const d = pts[b.b];
        if (!a || !d) continue;
        c.beginPath();
        c.moveTo(toX(a.x), toY(a.y));
        c.lineTo(toX(d.x), toY(d.y));
        c.stroke();
      }
      // Muscles (springy).
      c.strokeStyle = "#d33";
      c.lineWidth = 3;
      c.setLineDash([5, 3]);
      for (const mu of m.muscles) {
        const a = anchorPosition(mu.a, pts, m.bones);
        const d = anchorPosition(mu.b, pts, m.bones);
        c.beginPath();
        c.moveTo(toX(a.x), toY(a.y));
        c.lineTo(toX(d.x), toY(d.y));
        c.stroke();
        c.fillStyle = "#d33";
        for (const end of [mu.a, mu.b]) {
          if (typeof end === "number") continue;
          const point = anchorPosition(end, pts, m.bones);
          c.beginPath();
          c.arc(toX(point.x), toY(point.y), 3, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.setLineDash([]);
      // Nodes.
      pts.forEach((node, i) => {
        const r = node.radius * SCALE;
        const x = toX(node.x);
        const y = toY(node.y);
        c.fillStyle = "#e0b36a";
        c.strokeStyle = "#5a3b1c";
        c.lineWidth = 2;
        c.beginPath();
        c.arc(x, y, Math.max(2, r), 0, Math.PI * 2);
        c.fill();
        c.stroke();
        // ring the first node so node 0 is recognisable
        if (i === 0) {
          c.beginPath();
          c.arc(x, y, Math.max(2, r + 3), 0, Math.PI * 2);
          c.strokeStyle = "#3a6";
          c.stroke();
        }
      });
      c.restore();
    };

    const loop = (): void => {
      draw();
      raf = requestAnimationFrame(loop);
    };
    loop();

    window.addEventListener("resize", () => {
      resize();
    });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [terrain, morph, frameRef]);

  return <canvas ref={canvasRef} className="h-full w-full" />;
}
