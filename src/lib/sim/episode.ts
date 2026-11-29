import type { Genome, GAConfig, Morphology, Task, TerrainConfig } from "../../types";
import type { EpisodeResult } from "../ga/fitness";
import { createWorld, stepWorld } from "../physics/world";
import { buildCreature } from "../physics/creature";
import { networkSpec, readSensors, centreOfMassPos } from "../physics/sensors";
import { forward, outputToLength } from "../nn/network";
import type { PhysCreature, SimWorld } from "../physics/types";
import { createRunFallTracker } from "./runFall";

/**
 * Episode runner: steps one creature through one episode and produces the data
 * both evaluation (workers) and watch mode (main thread) consume.
 *
 * - Evaluation: call `runEpisode`, get back a numeric result (fast loop).
 * - Watch: call `createSession`, then call `session.step()` once per animation
 *   frame; because evaluation is deterministic, it reproduces the exact score.
 */

export interface EpisodeSession {
  world: SimWorld;
  creature: PhysCreature;
  result: EpisodeResult;
  finished: boolean;
  stepCount: number;
  /** advance one physics step; returns true when the episode is finished */
  step(): boolean;
  outputs: Float32Array;
}

/** Evaluate a genome in one episode (used by the GA workers). */
export function runEpisode(
  morph: Morphology,
  terrain: TerrainConfig,
  genome: Genome,
  config: GAConfig,
  task: Task = "run",
): EpisodeResult {
  const session = createSession(morph, terrain, genome, config, task);
  while (!session.step()) {
    /* keep stepping until finished */
  }
  return session.result;
}

/** Build a re-playable episode session for a genome. */
export function createSession(
  morph: Morphology,
  terrain: TerrainConfig,
  genome: Genome,
  config: GAConfig,
  task: Task = "run",
): EpisodeSession {
  const world = createWorld(terrain);
  const creature = buildCreature(world, morph);
  const spec = networkSpec(morph, config.hiddenSize);
  const sensorBuf = new Float32Array(spec.inputSize);
  const com = centreOfMassPos(creature);
  const fallTracker = task === "run" ? createRunFallTracker(creature, com.x) : null;

  const result: EpisodeResult = {
    steps: 0,
    maxSteps: config.maxSteps,
    startX: com.x,
    startY: com.y,
    rightmostX: com.x,
    finalX: com.x,
    maxRiseY: 0,
    collapsed: false,
    collapsedAt: -1,
  };

  return {
    world,
    creature,
    result,
    finished: false,
    stepCount: 0,
    outputs: new Float32Array(spec.outputSize),
    step() {
      if (this.finished) return true;

      // Sense → think → act. Pass the step count so the CPG oscillators advance.
      readSensors(this.creature, sensorBuf, this.stepCount);
      this.outputs = forward(sensorBuf, genome, spec);

      for (let i = 0; i < this.creature.muscles.length; i++) {
        const m = this.creature.muscles[i];
        const target = outputToLength(
          this.outputs[i] ?? 0,
          m.restLength,
          m.min / m.restLength,
          m.max / m.restLength
        );
        m.joint.setLength(target);
      }

      stepWorld(this.world.world);
      this.stepCount += 1;
      this.result.steps = this.stepCount;

      // Track metrics.
      const p = centreOfMassPos(this.creature);
      if (p.x > this.result.rightmostX) this.result.rightmostX = p.x;
      const rise = p.y - this.result.startY;
      if (rise > this.result.maxRiseY) this.result.maxRiseY = rise;

      // Finish conditions.
      const toppled = fallTracker?.step(p.x) ?? false;
      const fellDown = p.y < this.world.terrain.groundY - 1.2;
      const fellBack = p.x < this.result.startX - 6;
      const flownOff = p.x - this.result.startX > config.maxSteps * 0.4;

      if (this.stepCount >= config.maxSteps || toppled || fellDown || fellBack || flownOff) {
        this.result.finalX = p.x;
        const rightmostBeforeFall = fallTracker?.rightmostBeforeFall;
        if (rightmostBeforeFall !== undefined) this.result.runRightmostX = rightmostBeforeFall;
        this.result.collapsed = toppled || fellDown || fellBack;
        this.result.collapsedAt = this.stepCount;
        this.finished = true;
      }
      return this.finished;
    },
  };
}
