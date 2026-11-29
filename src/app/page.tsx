import Link from "next/link";

/**
 * Landing page: abstract, PEAS table and references — useful for demos/grading.
 * This is a server component; the simulator lives on the /simulator route.
 */
export default function Landing() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <p className="text-sm font-medium uppercase tracking-widest text-indigo-600">
        AI Mini Project · Tezpur University
      </p>
      <h1 className="mt-3 text-4xl font-bold">Neuroevolution of Virtual Creatures</h1>
      <p className="mt-4 text-lg text-slate-600">
        Muscle-bound bodies whose brains are small neural networks, evolved with a
        genetic algorithm. A simple sensor is enough for creatures to learn to run,
        jump and survive on different terrains — all simulated deterministically in
        the browser.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/simulator"
          className="rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white transition hover:bg-indigo-500"
        >
          Open the simulator →
        </Link>
        <Link
          href="/creatures"
          className="rounded-lg border border-slate-300 bg-white px-5 py-3 font-semibold text-indigo-700 transition hover:bg-indigo-50"
        >
          Create a creature
        </Link>
      </div>

      <section className="mt-12">
        <h2 className="text-xl font-semibold">PEAS description</h2>
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="px-4 py-2">Component</th>
                <th className="px-4 py-2">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-4 py-2 font-medium">Performance</td>
                <td className="px-4 py-2">
                  Horizontal distance (run), max jump height (jump), time upright (survive).
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-medium">Environment</td>
                <td className="px-4 py-2">
                  Flat ground, obstacles, pits, or stairs; simulated with planck.js physics at a fixed 1/50&nbsp;s step.
                </td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-medium">Actuators</td>
                <td className="px-4 py-2">Muscles — length-controlled springs connecting body nodes.</td>
              </tr>
              <tr>
                <td className="px-4 py-2 font-medium">Sensors</td>
                <td className="px-4 py-2">
                  Bone angles, normalised muscle lengths, ground-contact flags and centre-of-mass velocity.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold">Approach</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-600">
          <li>Fixed feedforward network (tanh hidden + output) whose weights are the genome.</li>
          <li>Genetic algorithm: tournament selection, uniform crossover, gaussian mutation, elitism.</li>
          <li>Evaluation runs on Web Workers; a seeded PRNG (mulberry32) keeps every run reproducible.</li>
          <li>Fitness landscapes are explored on flat, obstacle, pit and stair terrain.</li>
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-xl font-semibold">References</h2>
        <ul className="mt-3 list-disc pl-5 text-sm text-slate-600">
          <li>K. Sims, <em>Evolving Virtual Creatures</em>, SIGGRAPH 1994.</li>
          <li>planck.js — a JavaScript port of Box2D (https://github.com/shakiba/planck.js).</li>
          <li>S. Whiteson &amp; S. Sehnke (eds.), <em>Neuroevolution: the state of the art</em>.</li>
        </ul>
      </section>

      <footer className="mt-12 border-t border-slate-200 pt-4 text-xs text-slate-400">
        Client-only simulation · static export deploys free to Vercel.
      </footer>
    </main>
  );
}
