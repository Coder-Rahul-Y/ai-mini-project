# Neuroevolution with a Genetic Algorithm

*Artificial Intelligence mini-project · Tezpur University*

This project uses a **real-valued genetic algorithm (GA)** to evolve the weights and biases of a **feedforward neural network**. The network controls a virtual creature’s muscles. The genetic algorithm searches for controllers that make the creature travel farther on flat ground. Evolving a neural network this way is called **neuroevolution**.

## The idea in plain language

Imagine giving the same toy creature several different sets of movement instructions and seeing which set makes it travel farthest. Each controller can sense things like whether a foot is on the ground and how fast the creature is moving. It also gets a steady beat to work with. Based on those signals, it tells each muscle how short or long to try to become.

One controller might pull a muscle tighter when the front foot lands. Another might wait until the foot lifts. The simulator tries both and rewards the one that covers more eligible distance. The genetic algorithm makes the next generation of controllers by mixing and slightly changing the numbers from selected controllers. Every candidate uses the same body within a run.

## What goes into the neural network

The simulator reads these values before each physics step and passes them to the controller in this order.

| Input | Number of values | Meaning |
| --- | ---: | --- |
| Bone angle | One per bone | The direction from the bone’s first endpoint to its second, measured relative to horizontal and divided by π. `0` means pointing right, `0.5` means pointing up, and `−0.5` means pointing down. |
| Current muscle length relative to rest | One per muscle | The distance between attachment bodies divided by the muscle’s rest length, minus `1` and clamped to `[-1, 1]`. A value of `−0.2` means the muscle is 20% shorter than its rest length. |
| Ground contact | One per node | `1` when the node is flagged as touching the ground and `0` otherwise. |
| Body velocity | Two | The horizontal and vertical velocities averaged across the creature’s nodes. Each value is multiplied by `0.8` and clamped to `[-1, 1]`. |
| Timing signals | Four | A sine and cosine pair at 2 Hz and another pair at 1.25 Hz. The controller can use these signals to time movements even while the body is stationary. |

The total is `bones + muscles + nodes + 6`. A creature with one bone, one muscle, and three nodes has **11 inputs**. With the default eight hidden neurons and one output per muscle, its network has an **11 → 8 → 1** shape.

## What the algorithm evolves

Each candidate controller is encoded as a **genome**, a flat `Float32Array` of weights and biases. A weight controls how much one signal contributes to a neuron’s calculation. A bias adds a constant to that calculation before the neuron applies `tanh`.

| Genome entries | What they influence | Count for the 11 → 8 → 1 example |
| --- | --- | ---: |
| Input-to-hidden weights | How each hidden neuron combines readings such as foot contact, bone angle, and timing. | `11 × 8 = 88` |
| Hidden biases | How each hidden neuron responds to the same combination of inputs. | `8` |
| Hidden-to-output weights | How strongly each hidden neuron contributes to a particular muscle command. | `8 × 1 = 8` |
| Output biases | How much each muscle command shifts toward a shorter or longer target for the same hidden activations. | `1` |
| **Total** | For `I` inputs, `H` hidden neurons, and `O` outputs, the genome has `I × H + H + H × O + O` values. | **105** |

For example, a weight of `+0.4` on the front ground-contact input adds `0.4` to a hidden neuron’s calculation when the front node touches down. An offspring with a weight of `−0.2` subtracts `0.2` at touchdown. The rest of the network determines how that change affects the muscle. Both controllers receive `0` from that sensor while the front node is off the ground.

The weights and biases stay fixed during each episode. Between generations, crossover can mix any of the four groups of values, and mutation can change any of them. The body design, muscle attachments, rest lengths, length limits, and joint settings stay fixed for the run, as do the network architecture and oscillator frequencies.

## What the muscle commands do

The network applies `tanh` in its hidden and output layers. Each output is then mapped to a target length between the corresponding muscle’s minimum and maximum. If a muscle’s range is **40% to 180% of its rest length**, an output near `−1` requests a target near 40%, `0` requests 110% (the midpoint of the range), and an output near `+1` requests a target near 180%.

The physics engine moves the joint toward that target. At the next step, the controller receives the actual distance between the attachment points as part of its sensor readings. This lets the same controller adjust its next command as the creature moves and reacts to the ground.

## How one generation works

1. **Initialize the population.** At the start of a run, create random genomes using a seeded random number generator.
2. **Evaluate the controllers.** Run one physics episode per genome on flat ground and calculate its forward-distance score.
3. **Keep the elites.** Copy the highest-scoring genomes unchanged into the next generation.
4. **Select parents.** Run a tournament for each parent. Sample several candidates with replacement from the whole current generation, including the elites, and select the highest-scoring candidate in each tournament.
5. **Create and mutate offspring.** With the configured crossover probability, choose each gene independently from either parent with equal probability. Otherwise, clone the first parent. Then independently apply the mutation probability to each gene, adding zero-mean Gaussian noise to the selected values.
6. **Repeat.** Fill the next population with offspring, then evaluate it as a new generation. The simulator tracks best, average, and worst fitness.

## Reading the simulator panels

The **Neural network** panel samples the highlighted creature’s inputs, hidden activations, and muscle commands every second during replay. Blue and red indicate positive and negative values. Thicker connections show larger weights.

The **Parent mixing** panel displays each weight and bias as eight hex digits representing its exact 32-bit floating-point pattern. Purple and teal identify which parent supplied that position at the last crossover between distinct genomes that both contributed values. Amber marks a change in the crossover offspring, and rose marks a current value that differs from that offspring. Elite and single-parent copies keep the crossover history of the controller they descend from. A lineage with no crossover history displays neutral hex values.

## Run fitness

The score is the farthest eligible rightward distance from the starting position, with a minimum of zero. Fall markers can exclude distance covered during the lead-up to a fall.

The simulator measures position using the mean of the creature’s node positions. In the creature editor, you can mark a torso bone and any number of upper-body nodes to detect falls in Run mode. Each step counts toward a fall if the torso tilts at least 45° from vertical or at least one marked upper-body node touches terrain. After 0.4 consecutive seconds of this, the episode ends. The score excludes movement from the half-second before the first sign of falling onward. A stumble that clears before the episode ends keeps its distance credit. Creatures with no markers use their farthest point reached for the whole episode.

The fitness score is the feedback the GA uses to select controllers. It can search using this score without calculating gradients through the physics simulation.

## Default simulator settings

| Setting | Default |
| --- | --- |
| Population size | 100 controllers |
| Elites per generation | 5 |
| Tournament size | 3 draws per parent |
| Crossover probability | 70% per offspring |
| Mutation probability | 5% per gene |
| Mutation standard deviation | 0.1 |
| Hidden layer size | 8 neurons |
| Episode limit | 600 physics steps (12 simulated seconds) |
| Random seed | 1 |

## Where it is implemented

| Source | Role |
| --- | --- |
| [`src/lib/ga/population.ts`](src/lib/ga/population.ts) | Initializes genomes and constructs the next generation. |
| [`src/lib/ga/evolution.ts`](src/lib/ga/evolution.ts) | Evaluates the population, using Web Workers when available, and advances each generation. |
| [`src/lib/nn/genome.ts`](src/lib/nn/genome.ts) and [`src/lib/nn/network.ts`](src/lib/nn/network.ts) | Encode controller parameters and compute muscle commands. |
| [`src/lib/physics/sensors.ts`](src/lib/physics/sensors.ts) and [`src/lib/sim/episode.ts`](src/lib/sim/episode.ts) | Build the input vector and run the simulation loop. |
| [`src/lib/ga/fitness.ts`](src/lib/ga/fitness.ts) | Converts the episode measurements into a Run score. |
| [`src/store/useSimStore.ts`](src/store/useSimStore.ts) | Defines the simulator defaults. |
