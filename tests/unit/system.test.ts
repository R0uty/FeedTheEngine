import { describe, expect, test } from 'vitest';
import { PARTS_PER_TILE } from '../../src/data/corruption';
import { FIELD } from '../../src/data/journey';
import { engineReach, KINDS, perTile } from '../../src/data/kinds';
import { openSave } from '../../src/app/openSave';
import { serializeSave } from '../../src/saves/saveGame';
import { PLANET_KINDS, type PlanetKind } from '../../src/shared/planet';
import { Fields } from '../../src/simulation/fields';
import { Simulation } from '../../src/simulation/simulation';
import { kindText, traitsOf } from '../../src/ui/planetText';
import { FieldMap } from '../../src/world/fields';
import { generateWorld } from '../../src/world/generateWorld';
import { groundIn, makeSystem, starOf, STARS, systemAround } from '../../src/world/system';
import { build, editState, machine, PLENTY, ticks } from './factory';
import { siteFor } from './gateSite';

const numbers = Array.from({ length: 300 }, (_, i) => 1 + i * 3331);
const indexOf = (system: ReturnType<typeof makeSystem>, kind: PlanetKind) =>
  system.planets.findIndex((planet) => planet.kind === kind);
const gameOn = (kind: PlanetKind, number = 48213) => {
  const system = makeSystem(number);
  return new Simulation(groundIn(system, indexOf(system, kind)));
};

describe('a star system', () => {
  test('has one planet of every kind, each with a map and a name of its own', () => {
    for (const number of numbers) {
      const { planets } = makeSystem(number);
      expect(planets.map(({ kind }) => kind).sort()).toEqual([...PLANET_KINDS].sort());
      expect(new Set(planets.map(({ seed }) => seed)).size).toBe(6);
      expect(new Set(planets.map(({ name }) => name)).size).toBe(6);
      for (const { seed, name, isGone } of planets) {
        expect(seed).toBeGreaterThanOrEqual(1);
        expect(seed).toBeLessThanOrEqual(999_999);
        expect(name).not.toBe('');
        expect(isGone).toBe(false);
      }
    }
  });

  test('is the same for the same number, and another one for another', () => {
    expect(makeSystem(7)).toEqual(makeSystem(7));
    const orders = numbers.map((number) =>
      makeSystem(number)
        .planets.map(({ kind }) => kind)
        .join(),
    );
    expect(new Set(orders).size).toBeGreaterThan(200);
    expect(new Set(numbers.map(starOf))).toEqual(new Set(STARS));
  });

  test('around a planet from before keeps that planet as it was', () => {
    const { planets } = systemAround(5, 'green');
    expect(planets[0]).toEqual({
      ...{ seed: 5, name: 'Cinder', kind: 'ordinary', look: 'green', isGone: false },
    });
    expect(planets.map(({ kind }) => kind).sort()).toEqual([...PLANET_KINDS].sort());
    const second = systemAround(5, 'cinder', 1).planets;
    expect(second[0]?.name).toBe('Barrow');
    expect(second.filter(({ isGone }) => isGone).map(({ name }) => name)).toEqual(['Cinder']);
    for (const seed of numbers)
      expect(new Set(systemAround(seed, 'cinder').planets.map((p) => p.seed)).size).toBe(6);
  });
});

describe('every kind of planet', () => {
  test('can be made on any map, with all fields it promises', { timeout: 60_000 }, () => {
    for (const number of numbers)
      for (const { seed, kind } of makeSystem(number).planets) {
        const world = generateWorld(seed, 'home', 'round', kind);
        const { doubled, scars } = KINDS[kind];
        const { all } = new FieldMap(world);
        for (const item of ['crystal', 'soul_essence'] as const) {
          const count = doubled.includes(item) ? 4 : 2;
          expect(world.distantDeposits[item]).toHaveLength(count);
          // The ragged edge may leave a tile or two apart, as it always did.
          expect(all.filter((field) => field.item === item && field.tiles > 50)).toHaveLength(
            count,
          );
        }
        expect(world.scars).toHaveLength(scars);
        for (const { x, y, tiles } of world.scars) {
          // No building has such a middle, so no Demon Engine can take its place.
          expect([x % 2, y % 2]).toEqual([0, 1]);
          expect(Math.hypot(x - 256, y - 256) / 2).toBeGreaterThanOrEqual(40 + tiles);
          expect(Math.hypot(x - 256, y - 256) / 2).toBeLessThan(124 - tiles);
        }
      }
  });

  test('leaves the ordinary map as it is', () => {
    const texts = PLANET_KINDS.map((kind) => {
      const world = generateWorld(5, 'home', 'round', kind);
      const start = Object.values(world.startDeposits);
      return JSON.stringify([world.engineSite, world.coreSite, start, world.character]);
    });
    expect(new Set(texts).size).toBe(1);
    expect(
      generateWorld(5, 'home', 'round', 'crystal').distantDeposits.crystal.slice(0, 2),
    ).toEqual(generateWorld(5, 'home', 'round').distantDeposits.crystal);
  });

  test(
    'has room for a Gate once the Engine has corrupted what it will',
    { timeout: 60_000 },
    () => {
      for (const kind of PLANET_KINDS)
        for (const number of numbers.slice(0, 12)) {
          const reach = engineReach(6, kind);
          const simulation = editState(gameOn(kind, number), ({ planets: { home } }) => {
            for (const b of home.buildings) if (b.type === 'engine') b.stage = 6;
            home.corruption = [{ x: 256, y: 256, reach: reach * PARTS_PER_TILE }];
          });
          expect(siteFor(simulation), `${kind} in ${number}`).not.toBeNull();
        }
    },
  );

  test('holds what the map says of it', () => {
    expect(perTile('rich', 'iron_ore')).toBe(150);
    expect(perTile('burial', 'soul_essence')).toBe(FIELD.perTile);
    for (const kind of PLANET_KINDS) {
      const { fields, world } = gameOn(kind);
      const { x = 0, y = 0 } = world.startDeposits.iron_ore ?? {};
      const tiles = new FieldMap(world).at(x, y)?.tiles ?? 0;
      expect(fields?.level(x, y)?.holds).toBe(tiles * KINDS[kind].basicPerTile);
    }
    expect(() => new Fields(new FieldMap(generateWorld(5)), [[1, 1]], 'rich')).toThrow();
    expect(traitsOf('ordinary')).toEqual([]);
    expect(kindText('quiet')).toBe(
      'After six stages the Engine corrupts 15 tiles around it instead of 25. Iron, copper, coal and stone: 80 for each tile instead of 100.',
    );
  });
});

describe('old corruption', () => {
  test('is there from the start and never recedes', () => {
    const simulation = gameOn('rich');
    const before = structuredClone(simulation.state.planets.home.corruption);
    expect(before).toHaveLength(6);
    ticks(simulation, 2000);
    expect(simulation.state.planets.home.corruption).toEqual(before);
    const [scar] = simulation.world.scars;
    if (!scar) throw new Error('No scar');
    expect(simulation.ground.isCorrupted(scar.x / 2, (scar.y - 1) / 2)).toBe(true);
    expect(gameOn('ordinary').state.planets.home.corruption).toEqual([]);
  });

  test('survives saving, and slows a machine on it', () => {
    const start = editState(gameOn('scarred'), (state) => {
      state.planets.home.seen = Array.from({ length: 256 }, () => 'f'.repeat(64));
      for (const b of state.planets.home.buildings) if (b.type === 'core') b.stock = { ...PLENTY };
    });
    const { state } = start;
    expect(openSave(serializeSave(state, 0)).state).toEqual(state);
    const spot = start.world.scars
      .map(({ x, y }) => ({ x: x / 2, y: (y - 1) / 2 }))
      .find(({ x, y }) => start.checkPlacements([machine('furnace', x, y)]).ok);
    if (!spot) throw new Error('No room on any scar');
    build(start, machine('furnace', spot.x, spot.y));
    expect(start.ground.percentFor(machine('furnace', spot.x, spot.y))).toBe(50);
  });
});
