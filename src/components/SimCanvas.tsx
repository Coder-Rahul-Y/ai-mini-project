"use client";
import { useEffect, useRef } from "react";
import type { MutableRefObject } from "react";
import type { Morphology, TerrainConfig } from "../types";
import { buildRects } from "../lib/physics/world";

/** A single renderable snapshot of the world (in metres). */
export interface SceneFrame {
  nodes: Array<{ x: number; y: number; angle: number; radius: number }>;
  /** Additional live organisms shown behind the highlighted organism. */
  creatures?: Array<{
    nodes: Array<{ x: number; y: number; angle: number; radius: number }>;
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

interface NodePoint {
  x: number;
  y: number;
  angle: number;
  radius: number;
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
    angle: 0,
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

    const draw = (): void => {
      const width = canvas.getBoundingClientRect().width;
      const height = canvas.getBoundingClientRect().height;
      const originYpx = height * 0.82;

      // Background.
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, "#cfe8fb");
      grad.addColorStop(0.7, "#eef7ff");
      grad.addColorStop(1, "#8bcf76");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // A live frame is only trusted when it belongs to the currently selected
      // morphology; otherwise we show a resting preview of the selected one.
      const frame = frameRef.current;
      const livePopulation = frame && frame.morphId === morph.id ? frame.creatures : null;
      const nodes = livePopulation?.[0]?.nodes ??
        (frame && frame.morphId === morph.id ? frame.nodes : null) ??
        restingPreview(morph, terrain.groundY);
      const allNodes = livePopulation?.flatMap((creature) => creature.nodes) ?? nodes;
      const camX = allNodes.length ? allNodes.reduce((s, n) => s + n.x, 0) / allNodes.length : 1.5;

      const toX = (x: number): number => width / 2 + (x - camX) * SCALE;
      const toY = (y: number): number => originYpx - (y - terrain.groundY) * SCALE;

      // Terrain.
      const rects = buildRects(terrain);
      ctx.fillStyle = "#5b4636";
      for (const r of rects) {
        const x = toX(r.cx - r.hw);
        const y = toY(r.cy - r.hh);
        const w = r.hw * 2 * SCALE;
        const h = r.hh * 2 * SCALE;
        ctx.fillRect(x, y, w, h);
      }
      // Grass line on the ground surface.
      ctx.strokeStyle = "#3f6f2f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, toY(terrain.groundY));
      ctx.lineTo(width, toY(terrain.groundY));
      ctx.stroke();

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
        const a = pts[mu.a];
        const d = pts[mu.b];
        if (!a || !d) continue;
        c.beginPath();
        c.moveTo(toX(a.x), toY(a.y));
        c.lineTo(toX(d.x), toY(d.y));
        c.stroke();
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
        // small directional mark
        c.fillStyle = "#5a3b1c";
        c.beginPath();
        c.arc(x + Math.cos(node.angle) * r * 0.5, y + Math.sin(node.angle) * r * 0.5, 2, 0, Math.PI * 2);
        c.fill();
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
