# Neuroevolution of Virtual Creatures

A client-only evolution simulator: small neural networks control muscle-bound
bodies that learn to **run**, **jump** and **survive** on flat ground, obstacles,
pits and stairs. Physics runs in **planck.js** (a JavaScript port of Box2D),
evaluation is parallelised across **Web Workers**, and a seeded PRNG makes every
run reproducible.

Built for an AI mini-project (Tezpur University, 7th semester).

---

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # Vitest unit tests
npm run build      # static export to ./out (deployable to Vercel)
```

Two pages:

- `/` — landing page with abstract, PEAS table and references
- `/simulator` — canvas, control panel, GA params and the fitness chart

---

## How it works

1. **Morphology** (pure JSON) → nodes, bones (rigid), muscles (springs).
2. **Sensors** read bone angles, muscle lengths, ground-contact flags,
   centre-of-mass velocity **and CPG oscillators** into a fixed input vector.
   The oscillators (a synthetic pacemaker) are essential: a memoryless network
   otherwise hits a static equilibrium (creature stops → sensors freeze → muscle
   is constant → it can never start moving).
3. A fixed **feedforward network** (tanh hidden + output) whose weights **are**
   the genome; outputs map to muscle lengths: `rest · (min + (out+1)/2·(max−min))`.
4. A **genetic algorithm** (tournament selection, uniform crossover, gaussian
   mutation, elitism) evolves the weights, maximising the fitness for the task.
   Genomes are initialised with larger bias variance so the founding population
   drives its muscles — this "movement bootstrap" is what gives evolution a
   gradient to climb.
5. Evaluation runs in **Web Workers**; the main thread replays and draws the
   population live (best organism highlighted), updating the fitness chart.

**Why evolution needs the right morphology:** perfectly left/right-symmetric
bodies (e.g. a uniform triangle) can never produce *net* forward displacement —
mirror-reflecting the creature gives identical dynamics, so "run" fitness is
structurally zero. The provide `tipper`/`crawler` morphologies use **friction
asymmetry** (heavy rear node grips, light front foot glides) so contracting a
muscle tips the body forward and it genuinely translates.

**Determinism:** every random choice flows through a seeded `mulberry32` PRNG and
the physics uses a fixed 1/50 s step with fixed solver iterations, so the same
seed reproduces the same run. Watch mode replays the exact score the workers got.

---

## Folder structure (mirrors the design doc)

```
src/
  app/
    page.tsx                 landing + PEAS + references
    simulator/page.tsx       main simulator page (drives workers + watch)
    layout.tsx, globals.css
  components/
    SimCanvas.tsx            canvas renderer (terrain + creature)
    ControlPanel.tsx         run/pause/step, seed, task/terrain/morph, export/import
    GAParamsForm.tsx         population, mutation, crossover, etc.
    FitnessChart.tsx         best/avg fitness per generation (Recharts)
  lib/
    rng.ts                   seeded mulberry32 PRNG
    physics/
      world.ts               planck world, fixed step, contact tracker
      terrain.ts             named terrain presets
      creature.ts            morphology → planck bodies/joints
      sensors.ts             input vector builder
    nn/
      network.ts             feedforward forward pass
      genome.ts              flat weight array ↔ network
    ga/
      population.ts          init + one generation
      selection.ts           tournament
      crossover.ts           uniform
      mutation.ts            gaussian
      fitness.ts             run / jump / survive objectives
    sim/
      episode.ts             sense→think→act loop + session (watch mode)
      morphologies.ts        predefined creatures (JSON)
  workers/
    evaluator.worker.ts      evaluate a batch of genomes per worker
  store/
    useSimStore.ts           Zustand: generation, stats, config
  types/
    index.ts                 shared TypeScript interfaces
```

Shared types live in `src/types/index.ts` first — change them before any other
module so the whole team codes against the same interfaces.

---

## Module responsibilities (work-split by area)

| Area | Files | What lives there |
|---|---|---|
| Setup / UI | `app/*`, `components/*.tsx`, `store/` | shell, controls, charts, state |
| Physics core | `lib/physics/*` | world, terrain, creature, sensors |
| Neural network | `lib/nn/*` | forward pass, genome layout |
| Genetic algorithm | `lib/ga/*` | selection, crossover, mutation, population, fitness |
| Workers / episodes | `lib/sim/episode.ts`, `workers/` | episode runner + parallel evaluation |
| Visualization / report | `SimCanvas`, `FitnessChart` | rendering, charts, experiments, docs |

Matches the 6-member split in the proposal.

---

## Tests

```bash
npm test
```

Covers the claims that matter for the project:

- PRNG produces identical sequences per seed and stays in [0, 1).
- Genome length matches the network layout; crossover/mutation preserve it.
- Network output stays within [-1, 1] (tanh).
- Same genome + seed → same fitness twice (physics determinism).
- A zero-weight genome scores near zero (structural sanity check).

Reproduce a quick training run headlessly:

```bash
npx tsx scripts/bench.ts 15 run tipper   # best/avg per generation
```

### Suggested experiments for the report

Compare **fitness curves** by varying one factor at a time, each across ~5 seeds:

- mutation rate (e.g. 0.01 / 0.05 / 0.15) and mutation σ
- population size (e.g. 30 / 100 / 300)
- hidden-layer size (e.g. 4 / 8 / 16)
- terrain & task combos → does "run" beat "survive" on obstacles?

Report mean and spread per setting, plus the evolved behaviour per terrain.
Use **Export best** to save the best genome + config as JSON for reproducible
figures in the report.

---

## Known limitations & notes

- **API stability:** planck.js v1 changed its API vs. older versions (e.g.
  `Circle`/`Box`/`Edge` shape helpers, `world.on(...)` events, `new Worker(...)`
  asset import). Code here targets `planck@1.1.0`.
- **Physics stability:** creatures can jitter or "explode" if muscles oscillate
  too hard. Mitigated via a small fixed step and no continuous physics
  (`bullet` disabled). If you tune muscle paramters, keep step/frequency sane.
- **Bumping Next:** the pinned `next@14.2.x` has known advisories. Bumping to a
  patched 14.x/15.x is fine and requires no code changes, but do it deliberately
  so you can report the exact versions you ran experiments on.
- Cross-browser float determinism is consistent, but report results from a
  single browser + setup to be safe.