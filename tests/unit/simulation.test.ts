import { describe, expect, test } from 'vitest';
import type { Placement, Rotation } from '../../src/shared/building';
import { Simulation, type Command, type CommandResult } from '../../src/simulation/simulation';
import { placed } from './factory';

const SEED = 1;

/** Runs a command and returns its result. */
function run(simulation: Simulation, command: Command): CommandResult {
  const results: CommandResult[] = [];
  simulation.enqueue(command, (result) => results.push(result));
  simulation.applyCommands();
  expect(results).toHaveLength(1);
  return results[0] as CommandResult;
}

const place = (...placements: Placement[]): Command => ({ type: 'place_buildings', placements });
const furnace = (x: number, y: number, rotation: Rotation = 0): Placement => ({
  type: 'furnace',
  x,
  y,
  rotation,
});
const belt = (x: number, y: number, rotation: Rotation = 0): Placement => ({
  type: 'conveyor',
  x,
  y,
  rotation,
});

function findTile(simulation: Simulation, matches: (x: number, y: number) => boolean) {
  const { size } = simulation.world;
  for (let y = 0; y < size - 1; y++)
    for (let x = 0; x < size - 1; x++) if (matches(x, y)) return { x, y };
  throw new Error('No such tile');
}

describe('time and commands', () => {
  test('counts ticks', () => {
    const simulation = new Simulation(SEED);
    simulation.tick();
    simulation.tick();
    expect(simulation.state.tick).toBe(2);
  });

  test('applies a queued command at the next tick, not before', () => {
    const simulation = new Simulation(SEED);
    simulation.enqueue(place(furnace(108, 108)));
    expect(placed(simulation)).toEqual([]);
    simulation.tick();
    expect(placed(simulation)).toHaveLength(1);
    simulation.tick();
    expect(placed(simulation)).toHaveLength(1);
  });

  test('applies commands without advancing time, as needed while paused', () => {
    const simulation = new Simulation(SEED);
    expect(run(simulation, place(furnace(108, 108)))).toEqual({ ok: true });
    expect(simulation.state.tick).toBe(0);
    expect(placed(simulation)).toEqual([{ id: 2, ...furnace(108, 108) }]);
  });

  test('the state survives JSON', () => {
    const simulation = new Simulation(SEED);
    run(simulation, place(furnace(108, 108, 2), belt(110, 108)));
    expect(JSON.parse(JSON.stringify(simulation.state))).toEqual(simulation.state);
  });
});

describe('placing buildings', () => {
  test('a building occupies its whole footprint', () => {
    const simulation = new Simulation(SEED);
    run(simulation, place(furnace(108, 108)));
    for (const [x, y] of [
      [108, 108],
      [109, 108],
      [108, 109],
      [109, 109],
    ] as const) {
      expect(simulation.buildingAt(x, y)?.id).toBe(2);
      expect(run(simulation, place(belt(x, y)))).toEqual({
        ok: false,
        reason: 'occupied',
        index: 0,
      });
    }
    expect(simulation.buildingAt(110, 108)).toBeUndefined();
    expect(simulation.buildingAt(107, 108)).toBeUndefined();
  });

  test.each([
    [-1, 0],
    [0, -1],
    [255, 100],
    [100, 255],
    [108.5, 108],
  ])('rejects a furnace at %d, %d as out of bounds', (x, y) => {
    expect(run(new Simulation(SEED), place(furnace(x, y)))).toMatchObject({
      reason: 'out_of_bounds',
    });
  });

  test('rejects lava under any part of the footprint', () => {
    const simulation = new Simulation(SEED);
    const { world } = simulation;
    const spot = findTile(
      simulation,
      (x, y) => world.terrainAt(x, y) !== 'lava' && world.terrainAt(x + 1, y + 1) === 'lava',
    );
    expect(run(simulation, place(furnace(spot.x, spot.y)))).toMatchObject({ reason: 'lava' });
  });

  test('an extractor needs one resource under all of its tiles', () => {
    const simulation = new Simulation(SEED);
    const { world } = simulation;
    const covered = (x: number, y: number) => [
      world.depositAt(x, y),
      world.depositAt(x + 1, y),
      world.depositAt(x, y + 1),
      world.depositAt(x + 1, y + 1),
    ];
    const full = findTile(simulation, (x, y) => covered(x, y).every((d) => d === 'iron_ore'));
    const partial = findTile(
      simulation,
      (x, y) =>
        covered(x, y).filter((d) => d === 'iron_ore').length === 3 &&
        [0, 1].every((dx) => [0, 1].every((dy) => world.terrainAt(x + dx, y + dy) !== 'lava')),
    );
    const extractor = (at: { x: number; y: number }): Placement => ({
      type: 'extractor',
      ...at,
      rotation: 0,
    });
    expect(run(simulation, place(extractor(partial)))).toMatchObject({ reason: 'needs_deposit' });
    expect(run(simulation, place(extractor(full)))).toEqual({ ok: true });
  });

  test('a list is placed completely or not at all', () => {
    const simulation = new Simulation(SEED);
    run(simulation, place(furnace(110, 108)));
    const before = structuredClone(simulation.state);
    expect(run(simulation, place(belt(108, 108), belt(109, 108), belt(110, 108)))).toEqual({
      ok: false,
      reason: 'occupied',
      index: 2,
    });
    expect(simulation.state).toEqual(before);
    expect(simulation.buildingAt(108, 108)).toBeUndefined();
  });

  test('rejects a list that overlaps itself', () => {
    const simulation = new Simulation(SEED);
    expect(run(simulation, place(furnace(108, 108), furnace(109, 109)))).toMatchObject({
      reason: 'occupied',
      index: 1,
    });
  });

  test('a conveyor placed on a conveyor turns it', () => {
    const simulation = new Simulation(SEED);
    run(simulation, place(belt(108, 108, 0)));
    expect(run(simulation, place(belt(108, 108, 1)))).toEqual({ ok: true });
    expect(placed(simulation)).toEqual([{ id: 2, ...belt(108, 108, 1) }]);
    expect(simulation.buildingAt(108, 108)?.rotation).toBe(1);
  });

  test('checking a placement gives the same answer as the command and changes nothing', () => {
    const simulation = new Simulation(SEED);
    run(simulation, place(furnace(108, 108)));
    const before = structuredClone(simulation.state);
    for (const placement of [furnace(109, 108), furnace(110, 108), furnace(-1, 0)]) {
      const check = simulation.checkPlacements([placement]);
      expect(simulation.state).toEqual(before);
      const copy = new Simulation(SEED);
      run(copy, place(furnace(108, 108)));
      expect(run(copy, place(placement))).toEqual(check);
    }
  });
});

describe('removing buildings', () => {
  test('frees the footprint and never reuses the ID', () => {
    const simulation = new Simulation(SEED);
    run(simulation, place(furnace(108, 108)));
    expect(run(simulation, { type: 'remove_building', id: 2 })).toEqual({ ok: true });
    expect(placed(simulation)).toEqual([]);
    expect(simulation.buildingById(2)).toBeUndefined();
    expect(run(simulation, place(furnace(109, 109)))).toEqual({ ok: true });
    expect(placed(simulation)[0]?.id).toBe(3);
  });

  test('rejects an unknown ID', () => {
    expect(run(new Simulation(SEED), { type: 'remove_building', id: 9 })).toEqual({
      ok: false,
      reason: 'not_found',
    });
  });

  test('every change raises the revision, so the renderer knows when to look', () => {
    const simulation = new Simulation(SEED);
    const start = simulation.revision;
    run(simulation, place(furnace(-1, 0)));
    expect(simulation.revision).toBe(start);
    run(simulation, place(belt(108, 108)));
    const placed = simulation.revision;
    expect(placed).toBeGreaterThan(start);
    run(simulation, { type: 'remove_building', id: 2 });
    expect(simulation.revision).toBeGreaterThan(placed);
  });
});
