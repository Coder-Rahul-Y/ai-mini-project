/**
 * Headless diagnostic: run the real EvolutionController (no browser) and print
 * fitness per generation, so we can see whether the GA is actually climbing.
 *
 *   npx tsx scripts/bench.ts [generations] [task]
 */
import { EvolutionController } from "../src/lib/ga/evolution";
import { terrainConfig } from "../src/lib/physics/terrain";
import { getMorphology } from "../src/lib/sim/morphologies";
import type { GAConfig, Task } from "../src/types";

const generations = Number(process.argv[2]) || 12;
const task = (process.argv[3] as Task) || "run";
const morphId = process.argv[4] || "tipper";

const config: GAConfig = {
  populationSize: 100,
  mutationRate: 0.05,
  mutationSigma: 0.1,
  crossoverProb: 0.7,
  eliteCount: 5,
  tournamentSize: 3,
  hiddenSize: 8,
  maxSteps: 600,
  seed: 1,
};

async function main() {
  const ctrl = new EvolutionController({
    config,
    morph: getMorphology(morphId),
    terrain: terrainConfig("flat"),
    task,
  });

  const t0 = Date.now();
  console.log(`task=${task} morph=walker population=${config.populationSize} maxSteps=${config.maxSteps}\n`);
  console.log(`${"gen".padEnd(4)} ${"best".padEnd(10)} ${"avg".padEnd(10)} ${"worst".padEnd(10)}`);
  console.log("-".repeat(40));
  for (let g = 1; g <= generations; g++) {
    const res = await ctrl.runGeneration();
    console.log(
      `${g.toString().padEnd(4)} ${res.stats.best.toFixed(5).padEnd(10)} ` +
        `${res.stats.avg.toFixed(5).padEnd(10)} ${res.stats.worst.toFixed(5).padEnd(10)}`
    );
  }
  console.log(`\ndone in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  ctrl.dispose();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});