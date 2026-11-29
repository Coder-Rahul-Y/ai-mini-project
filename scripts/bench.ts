/**
 * Headless diagnostic: run the real EvolutionController (no browser) and print
 * fitness per generation, so we can see whether the GA is actually climbing.
 *
 *   npm exec -- vite-node scripts/bench.ts [generations] <creature.json>
 */
import { readFileSync } from "node:fs";
import { EvolutionController } from "../src/lib/ga/evolution";
import { validateCreature } from "../src/lib/sim/customCreatures";
import { DEFAULT_CONFIG } from "../src/store/useSimStore";
import type { Morphology } from "../src/types";

const generations = Number(process.argv[2]) || 12;
const creatureFile = process.argv[3];

async function main() {
  if (!creatureFile) throw new Error("Usage: npm exec -- vite-node scripts/bench.ts <generations> <creature.json>");
  const data = JSON.parse(readFileSync(creatureFile, "utf8"));
  const morph = (data?.morphology ?? data) as Morphology;
  const error = validateCreature(morph);
  if (error) throw new Error(error);
  const config = DEFAULT_CONFIG;
  const ctrl = new EvolutionController({ config, morph });

  const t0 = Date.now();
  console.log(`Run on flat ground · ${morph.name} · population ${config.populationSize} · ${config.maxSteps} steps\n`);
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
