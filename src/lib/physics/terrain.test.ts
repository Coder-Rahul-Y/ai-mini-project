import { Circle } from "planck";
import { describe, expect, it } from "vitest";
import { TERRAIN_PRESETS } from "./terrain";
import { createWorld, listenForNodeLandings, stepWorld } from "./world";

describe("terrain collision surfaces", () => {
  it.each(Object.values(TERRAIN_PRESETS))("keeps a fast body supported past 46 m on $kind", (terrain) => {
    const { world } = createWorld(terrain);
    const body = world.createDynamicBody({
      position: { x: 39, y: 0.14 },
      linearVelocity: { x: 14, y: 0 },
      fixedRotation: true,
    });
    body.createFixture(Circle(0.12), { density: 1, friction: 0 });

    for (let i = 0; i < 35; i++) stepWorld(world);

    expect(body.getPosition().x).toBeGreaterThan(46);
    expect(body.getPosition().y).toBeCloseTo(0.12, 1);
  });

  it("lets a body fall into an intentional pit", () => {
    const { world } = createWorld(TERRAIN_PRESETS.holes);
    const body = world.createDynamicBody({ position: { x: 8, y: 0.14 } });
    body.createFixture(Circle(0.12), { density: 1 });

    for (let i = 0; i < 35; i++) stepWorld(world);

    expect(body.getPosition().y).toBeLessThan(-1.2);
  });

  it("reports a landing once for a selected node and ignores other bodies", () => {
    const { world } = createWorld(TERRAIN_PRESETS.flat);
    const node = world.createDynamicBody({ position: { x: 0, y: 1 } });
    const silentNode = world.createDynamicBody({ position: { x: 2, y: 0.25 } });
    for (const body of [node, silentNode]) body.createFixture(Circle(0.12), { density: 1 });
    const landings: number[] = [];
    const stopListening = listenForNodeLandings(world, [{ body: node, radius: 0.12, nodeIndex: 0 }], (speed) => {
      landings.push(speed);
    });

    for (let i = 0; i < 10; i++) stepWorld(world);
    expect(landings).toEqual([]);
    for (let i = 0; i < 50; i++) stepWorld(world);
    expect(landings).toHaveLength(1);
    expect(landings[0]).toBeGreaterThan(3);

    stopListening();
    node.setLinearVelocity({ x: 0, y: 3 });
    for (let i = 0; i < 40; i++) stepWorld(world);
    expect(landings).toHaveLength(1);
  });
});
