# Neuroevolution with a Genetic Algorithm

*Artificial Intelligence mini-project · Tezpur University*

This project uses a **real-valued genetic algorithm (GA)** to evolve the weights and biases of a **feedforward neural network**. The network controls a virtual creature’s muscles. The genetic algorithm searches for controllers that make the creature run farther, jump higher, or survive longer in a physics simulation. Evolving a neural network this way is called **neuroevolution**.

## What the algorithm evolves

Each candidate controller is encoded as a **genome**, a flat `Float32Array` of neural network weights and biases. For a network with `I` inputs, `H` hidden neurons, and `O` outputs, the genome has `I × H + H + H × O + O` values. The selected creature’s body and the network architecture are fixed for a run.

At each simulation step, the controller receives bone angles, muscle lengths relative to rest, ground contacts, body velocity, and periodic sine and cosine inputs. The periodic inputs give the controller a rhythm it can use to coordinate movement. The network applies `tanh` in its single hidden layer and output layer. Each output is mapped to a target length for one muscle. The controller’s weights stay fixed during the episode, and the genetic algorithm produces new controllers between generations.

## How one generation works

1. **Initialize the population.** At the start of a run, create random genomes using a seeded random number generator.
2. **Evaluate the controllers.** Run one physics episode per genome on the selected terrain and calculate its fitness for the selected task.
3. **Keep the elites.** Copy the highest-scoring genomes unchanged into the next generation.
4. **Select parents.** Run a tournament for each parent. Sample several candidates with replacement and select the highest-scoring candidate in each tournament.
5. **Create and mutate offspring.** With the configured crossover probability, choose each gene independently from either parent with equal probability. Otherwise, clone the first parent. Then independently apply the mutation probability to each gene, adding zero-mean Gaussian noise to the selected values.
6. **Repeat.** Fill the next population with offspring, then evaluate it as a new generation. The simulator tracks best, average, and worst fitness.

## Fitness functions

| Task | Score the GA maximizes |
| --- | --- |
| Run | Maximum rightward distance reached from the starting position, with a minimum of zero. |
| Jump | Maximum vertical rise above the starting height, multiplied by 10. |
| Survive | Percentage of the episode completed (0–100), plus 0.5 points per metre of rightward displacement at the end. |

The simulator measures position using the mean of the creature’s node positions. The Run score uses the farthest point reached, so a creature that tumbles forward and then slides back keeps credit for its farthest reach. The fitness score is the feedback the GA uses to select controllers. It can search using this score without calculating gradients through the physics simulation.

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
| [`src/lib/ga/fitness.ts`](src/lib/ga/fitness.ts) | Converts the episode measurements into a task score. |
| [`src/store/useSimStore.ts`](src/store/useSimStore.ts) | Defines the simulator defaults. |
