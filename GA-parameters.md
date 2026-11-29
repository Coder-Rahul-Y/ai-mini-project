# Genetic algorithm parameters

Think of each controller as a **recipe for moving the same creature**. The simulator tests controllers on flat ground in Run mode, scores their eligible forward distance, and makes the next generation by keeping, mixing, and tweaking those recipes.

| Setting | Default | What it means |
| --- | ---: | --- |
| **Population** | 100 | How many controllers the simulator tests per generation. A bigger population tries more ideas at once and takes more work to evaluate. |
| **Elites** | 5 | The five highest-scoring controllers get an exact copy in the next generation and can also be selected as parents. With the defaults, that leaves 95 spots for offspring. |
| **Tournament size** | 3 | To choose **one parent**, the simulator draws three candidates at random and picks the highest scorer among those draws. It does this again for the second parent. A bigger tournament makes it more likely that the top scorers become parents. |
| **Crossover probability** | 70% | Each offspring has a 70% chance of mixing two parents’ recipes. When it mixes them, it flips a coin for **each number** to pick which parent supplies it. Otherwise, it starts as a copy of the first parent. |
| **Mutation rate** | 5% | After the offspring is made, **each number** has its own 5% chance of being tweaked. In a controller with 105 numbers, about **five numbers per offspring** get tweaked on average. |
| **Mutation σ** | 0.1 | Controls **how big the tweaks are**. If a number starts at `0.50`, one mutation might move it to `0.57` and another might move it to `0.39`. A bigger σ makes larger changes more common. |
| **Hidden neurons** | 8 | How many units the controller uses to combine readings like foot contact, body speed, and timing before issuing muscle commands. More hidden neurons give the controller more ways to respond and give evolution more numbers to tune. |
| **Episode duration** | 12 simulated seconds | The maximum time each controller gets to show what it can do. An episode can end early if the creature falls or leaves the allowed area. |
| **Random seed** | 1 | The starting number for the simulator’s random choices. Reusing the same seed and settings lets you repeat a run. A new seed gives you a different starting batch of controllers and different random choices. |

**Crossover** decides whose numbers the offspring inherits. **Mutation rate** decides how often a number gets tweaked. **Mutation σ** decides how large that tweak tends to be. Every offspring can mutate, including one that started as a copy of a single parent.

[Simulator defaults](src/store/useSimStore.ts) · [Next-generation logic](src/lib/ga/population.ts)
