import { describe, expect, test } from 'vitest';
import { PARTS_PER_TILE } from '../../src/data/corruption';
import { FIELD } from '../../src/data/journey';
import { engineReach, KINDS, perTile } from '../../src/data/kinds';
import { openSave } from '../../src/app/openSave';
import { serializeSave } from '../../src/saves/saveGame';
import type { Placement } from '../../src/shared/building';
import { PLANET_KINDS, STARS, type PlanetKind } from '../../src/shared/planet';
import { Fields } from '../../src/simulation/fields';
import { Simulation } from '../../src/simulation/simulation';
import { kindText, traitsOf } from '../../src/ui/planetText';
import { makePlanet } from '../../src/world/belt';
import { lookOf } from '../../src/world/character';
import { FieldMap } from '../../src/world/fields';
import { generateWorld } from '../../src/world/generateWorld';
import { choosePlace } from '../../src/world/landing';
import { groundIn, makeSystem, starOf, systemAround } from '../../src/world/system';
import { placeOn, refusedPlace } from './beltLanding';
import { build, editState, machine, PLENTY, roundIn, ticks } from './factory';
import { gateAt, siteFor } from './gateSite';

const numbers = Array.from({ length: 300 }, (_, i) => 1 + i * 3331);
const indexOf = (system: ReturnType<typeof makeSystem>, kind: PlanetKind) =>
  system.planets.findIndex((planet) => planet.kind === kind);
const gameOn = (kind: PlanetKind, number = 48213) => {
  const system = makeSystem(number);
  return new Simulation(roundIn(system, indexOf(system, kind)));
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

describe('a new game', () => {
  const system = makeSystem(48213);
  const planet = indexOf(system, 'scarred');
  const at = placeOn(system, planet);

  test('is on a belt, at the place to land', () => {
    const { seed = 0, look } = system.planets[planet] ?? {};
    const ground = { seed, map: 'belt', at, rules: 'journey', from: { system, planet } };
    expect(groundIn(system, planet, at)).toStrictEqual(ground);
    const { state, world } = new Simulation(groundIn(system, planet, at));
    expect(state).toMatchObject({ seed, look, map: 'belt', landing: at, journey: { planet } });
    expect(world.kind).toBe('scarred');
    const far = { x: at.x + 384, y: at.y };
    expect(new Simulation(groundIn(system, planet, far)).state).toEqual(state);
  });

  test('keeps the look of its planet, also in a system from before looks followed the number', () => {
    const old = systemAround(7, 'cinder', 1);
    expect(lookOf(7)).toBe('green');
    const { state } = new Simulation(groundIn(old, 0, placeOn(old, 0)));
    expect(state.look).toBe('cinder');
    // One planet of that system was gone. In a new journey, none is.
    expect(openSave(serializeSave(state, 0)).state).toEqual(state);
  });

  test('does not begin on a belt where the Engine cannot land, or under linked rules', () => {
    const lava = refusedPlace({ system, planet }, 'lava');
    expect(() => new Simulation(groundIn(system, planet, lava))).toThrow('lava');
    const belt = { seed: system.planets[planet]?.seed ?? 0, map: 'belt' } as const;
    const from = { system, planet };
    expect(() => new Simulation({ ...belt, at, from })).toThrow('journey');
    expect(() => new Simulation({ ...belt, rules: 'journey', from })).toThrow('place to land');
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

test('what is told about crystal and mass graves is so on the ground', () => {
  const words = { 2: 'Two', 4: 'Four', 8: 'Eight' } as Record<number, string>;
  for (const map of ['belt', 'round'] as const)
    for (const kind of ['crystal', 'burial', 'scarred'] as const) {
      const worldOf = (of: PlanetKind) => {
        const at = map === 'belt' ? choosePlace(makePlanet(7, of)) : undefined;
        return generateWorld(7, 'home', map, of, at).distantDeposits;
      };
      const [special, usual] = [worldOf(kind), worldOf('ordinary')];
      const told = [];
      if (kind !== 'burial')
        told.push(
          `${words[special.crystal?.length ?? 0]} crystal fields instead of ${words[usual.crystal?.length ?? 0]?.toLowerCase()}`,
        );
      if (kind !== 'crystal')
        told.push(
          `${words[special.soul_essence?.length ?? 0]} mass graves instead of ${words[usual.soul_essence?.length ?? 0]?.toLowerCase()}`,
        );
      const good = traitsOf(kind, map).filter(({ isGood }) => isGood);
      expect(good.map(({ text }) => text).sort()).toEqual(told.sort());
    }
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

  /** On the second planet, with everything open, seen and paid for. */
  const veteran = (stage = 12) =>
    editState(gameOn('scarred'), (state) => {
      state.planets.home.seen = Array.from({ length: 256 }, () => 'f'.repeat(64));
      const isSecond = stage > 6;
      if (state.journey) state.journey.place = isSecond ? 1 : 0;
      for (const b of state.planets.home.buildings) {
        if (b.type === 'core') b.stock = { ...PLENTY };
        if (b.type === 'engine')
          Object.assign(b, { stage, from: isSecond ? 6 : 0, until: isSecond ? 12 : 6 });
      }
    });
  /** Where all of this has room, seen from the middle of a patch. */
  const roomOnScar = (simulation: Simulation, layout: readonly Placement[]) => {
    for (const { x, y } of simulation.world.scars)
      for (let dx = -8; dx <= 8; dx++)
        for (let dy = -8; dy <= 8; dy++) {
          const placed = layout.map((entry) => ({
            ...entry,
            x: entry.x + x / 2 + dx,
            y: entry.y + (y - 1) / 2 + dy,
          }));
          if (simulation.checkPlacements(placed).ok) return placed;
        }
    throw new Error('No room on any patch');
  };

  test('is ground for a Gate', () => {
    const simulation = veteran(6);
    expect(simulation.checkPlacements(roomOnScar(simulation, [gateAt(0, 0)])).ok).toBe(true);
  });

  test('is held back by a Ward, and is there again without power', () => {
    const start = veteran();
    const placed = roomOnScar(start, [
      { type: 'ward', x: 0, y: 0, rotation: 0 },
      { type: 'infernal_generator', x: 0, y: 4, rotation: 0 },
      { type: 'infernal_pole', x: -1, y: 3, rotation: 0 },
    ]);
    const [ward] = placed;
    if (!ward) throw new Error('No Ward');
    build(start, ...placed);
    const withFuel = (count: number) =>
      editState(start, (state) => {
        for (const b of state.planets.home.buildings)
          if (b.type === 'infernal_generator') b.fuel = count ? { refined_essence: count } : {};
      });
    const [held, dark] = [withFuel(2), withFuel(0)];
    ticks(held, 1);
    ticks(dark, 1);
    expect(held.ground.isCorrupted(ward.x, ward.y)).toBe(false);
    expect(dark.ground.isCorrupted(ward.x, ward.y)).toBe(true);
    // That of the Engine comes after it.
    expect(held.state.planets.home.corruption.slice(0, 6)).toEqual(
      start.state.planets.home.corruption,
    );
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
