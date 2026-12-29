import { describe, expect, test } from 'vitest';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import type { Ground } from '../../src/shared/planet';
import { Simulation } from '../../src/simulation/simulation';
import { generateWorld } from '../../src/world/generateWorld';
import { editState, line, machine, run } from './factory';

const PLANET: Ground = { seed: 4, map: 'round' };
const start = () => new Simulation(PLANET);
const home = (simulation: Simulation) => {
  const planet = simulation.planet('home');
  if (!planet) throw new Error('No home');
  return planet;
};
/** The first tile east of the Engine, on its row, that nobody has seen. */
const edgeOf = (simulation: Simulation, y = 128) => {
  let x = 132;
  while (home(simulation).isSeen(x, y)) x++;
  return x;
};
const place = (simulation: Simulation, ...placements: ReturnType<typeof line>) =>
  run(simulation, { type: 'place_buildings', placements });

describe('what can be seen', () => {
  test('at the start: the Engine, the Core and all first ore, on every planet', () => {
    for (let seed = 1; seed <= 60; seed++)
      for (const planet of ['home', 'frozen'] as const) {
        const world = generateWorld(seed, planet, 'round');
        const isSeen = (x: number, y: number) => (2 * x - 255) ** 2 + (2 * y - 255) ** 2 <= 68 ** 2;
        for (const { x: sx, y: sy } of Object.values(world.startDeposits))
          for (let y = sy - 5; y <= sy + 5; y++)
            for (let x = sx - 5; x <= sx + 5; x++)
              if (world.depositAt(x, y)) expect([seed, x, y, isSeen(x, y)]).toContain(true);
      }
    const simulation = start();
    expect(home(simulation).isSeen(128 + 33, 128)).toBe(true);
    expect(home(simulation).isSeen(128 + 34, 128)).toBe(false);
    expect(home(simulation).isSeen(-1, 128)).toBe(false);
  });

  test('a building uncovers the ground around it, a large one more', () => {
    const simulation = start();
    const x = edgeOf(simulation) - 1;
    const { sightRevision } = home(simulation);
    expect(place(simulation, ...line([x, 128], [x, 128]))).toEqual({ ok: true });
    expect(home(simulation).isSeen(x + 8, 128)).toBe(true);
    expect(home(simulation).isSeen(x + 9, 128)).toBe(false);
    expect(home(simulation).sightRevision).toBeGreaterThan(sightRevision);

    const other = start();
    const west = 95;
    expect(place(other, machine('furnace', west, 128))).toEqual({ ok: true });
    expect(home(other).isSeen(west - 13, 128)).toBe(true);
    expect(home(other).isSeen(west - 15, 128)).toBe(false);
  });

  test('stays so after demolishing, saving and loading', () => {
    const simulation = start();
    const x = edgeOf(simulation) - 1;
    place(simulation, ...line([x, 128], [x, 128]));
    const id = simulation.buildingAt(x, 128)?.id ?? 0;
    expect(run(simulation, { type: 'remove_building', id })).toEqual({ ok: true });
    const loaded = new Simulation(parseSave(serializeSave(simulation.state, 0)).state);
    expect(home(loaded).isSeen(x + 8, 128)).toBe(true);
    expect(home(loaded).isSeen(x + 9, 128)).toBe(false);
    expect(loaded.state).toEqual(simulation.state);
  });

  test('nothing can be built elsewhere, whatever lies there', () => {
    const simulation = start();
    const x = edgeOf(simulation);
    // A line cannot uncover its own way.
    expect(place(simulation, ...line([x - 2, 128], [x + 3, 128]))).toEqual({
      ok: false,
      reason: 'unseen',
      index: 2,
    });
    // Half of it in the dark.
    expect(place(simulation, machine('furnace', x - 1, 128))).toMatchObject({ reason: 'unseen' });
    const { world } = simulation;
    for (let y = 20; y < 236; y += 3)
      for (let dx = 20; dx < 236; dx += 3)
        if (world.terrainAt(dx, y) && !home(simulation).isSeen(dx, y))
          expect(
            simulation.checkPlacements([{ type: 'conveyor', x: dx, y, rotation: 0 }]),
          ).toMatchObject({ reason: 'unseen' });
  });
});

describe('a save from before there was fog', () => {
  const old = (simulation: Simulation) => {
    const save = JSON.parse(serializeSave(simulation.state, 0)) as {
      version: number;
      state: { planets: Record<string, { seen?: unknown } | null> };
    };
    save.version = 6;
    for (const planet of Object.values(save.state.planets)) delete planet?.seen;
    return JSON.stringify(save);
  };

  test('opens with the start and the surroundings of all buildings in sight', () => {
    const simulation = editState(start(), (state) => {
      state.planets.home.buildings.push({ id: 3, type: 'power_pole', x: 60, y: 60, rotation: 0 });
      state.nextId = 4;
    });
    const planet = home(new Simulation(parseSave(old(simulation)).state));
    expect(planet.isSeen(60, 60)).toBe(true);
    expect(planet.isSeen(68, 60)).toBe(true);
    expect(planet.isSeen(69, 60)).toBe(false);
    expect(planet.isSeen(128, 95)).toBe(true);
  });
});
