import { describe, expect, test } from 'vitest';
import { FIELD } from '../../src/data/journey';
import { KINDS } from '../../src/data/kinds';
import type { GuideStep } from '../../src/shared/guide';
import type { ItemId } from '../../src/shared/items';
import type { Tile } from '../../src/shared/building';
import { Fields } from '../../src/simulation/fields';
import { Search } from '../../src/simulation/search';
import { Simulation } from '../../src/simulation/simulation';
import { guideText } from '../../src/ui/guideText';
import { LAVA, landOn, makePlanet, survey } from '../../src/world/belt';
import { FieldMap } from '../../src/world/fields';
import type { WorldMap } from '../../src/world/generateWorld';
import { gridOf, squaredDistance } from '../../src/world/grid';
import { makeSystem } from '../../src/world/system';
import { SEED } from './factory';

const GRID = gridOf('belt');

/** What the search says on a real planet with nothing built and everything in sight, unless told otherwise. */
function look(
  system: number,
  planet: number,
  at: Tile,
  isEmpty: (inReach: boolean) => boolean,
  isSeen: (x: number, y: number, world: WorldMap) => boolean = () => true,
) {
  const { seed, kind } = makeSystem(system).planets[planet] ?? {};
  if (seed === undefined || !kind) throw new Error('No such planet');
  const world = landOn(makePlanet(seed, kind), at);
  const map = new FieldMap(world);
  const holds = (item: ItemId) =>
    ['crystal', 'soul_essence'].includes(item) ? FIELD.perTile : KINDS[kind].basicPerTile;
  const fields = new Fields(
    map,
    map.all
      .filter(({ inReach }) => isEmpty(inReach))
      .map(({ key, item, tiles }) => [key, tiles * holds(item)]),
    kind,
  );
  const search = new Search({
    world,
    buildings: [{ id: 1, type: 'core', ...world.coreSite, rotation: 0, stock: {} }],
    isSeen: (x, y) => isSeen(x, y, world),
    buildingAt: () => undefined,
    fields,
  });
  return { world, map, fields, search };
}

describe('the search on a belt', () => {
  // Iron lies on an island 18 tiles from here, nearer than any that is left on the land of the Engine.
  const ISLAND = [106, 3, { x: 342, y: 86 }] as const;

  test('finds nothing where no conveyor can lead', () => {
    const { world, map, fields, search } = look(...ISLAND, (inReach) => inReach);
    expect(map.all.some(({ item, inReach }) => item === 'iron_ore' && !inReach)).toBe(true);
    const found = search.find('iron_ore', 'extractor');
    if (found.kind !== 'here') throw new Error('Nothing found');
    // Exhausted ore at hand is worth more than fresh ore that cannot be brought home.
    expect(world.canReach(found.at.x, found.at.y)).toBe(true);
    // So the guide does not promise a better field either.
    expect(fields.levels('iron_ore').every(({ left }) => left === 0)).toBe(true);
  });

  test('says why ore in sight beyond lava is of no use', () => {
    // The surroundings of the Engine without any ore, and all islands.
    const { search } = look(
      ...ISLAND,
      () => false,
      (x, y, { grid, start, canReach }) =>
        !canReach(x, y) || squaredDistance(grid, start, { x, y }) < 10 ** 2,
    );
    const found = search.find('iron_ore', 'extractor');
    expect(found).toMatchObject({ kind: 'hidden', glimpsed: false, cutOff: true });
    if (found.kind !== 'hidden') throw new Error('Found');
    const step: GuideStep = {
      ...found,
      kind: 'explore',
      item: 'iron_ore',
      building: 'extractor',
    };
    expect(guideText(step, new Simulation(SEED).progress)).toMatch(
      /^The Iron Ore in sight lies beyond lava, where no conveyor can lead[.] The way to more leads /,
    );
  });

  test('leads around lava, and not over land that touches only by a corner', () => {
    const start = { x: 0, y: 62 };
    // A strip of land leads straight to the crystal but touches both sides only by a corner. The way
    // that conveyors can take is far in the south.
    const isLand = (east: number, south: number) => {
      const isStrip = south === 0 && east >= 50 && east <= 58;
      const isWay = south >= 28 && south <= 32 && east >= 0 && east <= 80;
      const isNear = Math.abs(east) <= (south < 0 ? 49 : 47);
      const isFar = east >= (south < 0 ? 59 : 61) && east <= 80;
      return isStrip || isWay || isNear || isFar;
    };
    const terrain = new Uint8Array(GRID.width * GRID.height).fill(LAVA);
    for (let y = 0; y < GRID.height; y++)
      for (let x = 0; x < GRID.width; x++)
        if (isLand(GRID.across(start.x, x), y - start.y)) terrain[GRID.key(x, y)] = 0;
    const world = landOn(
      survey({
        seed: 1,
        kind: 'ordinary',
        character: { terrain: 'plains', ore: 'even' },
        scars: [],
        terrain,
        fields: [{ x: 70, y: 62, radius: 6, item: 'crystal' }],
        startRadius: 4,
      }),
      start,
    );
    expect([world.canReach(70, 62), world.canReach(54, 62)]).toEqual([true, false]);
    const found = new Search({
      world,
      buildings: [{ id: 1, type: 'core', x: 0, y: 60, rotation: 0, stock: {} }],
      isSeen: (x) => Math.abs(GRID.across(start.x, x)) <= 40,
      buildingAt: () => undefined,
      fields: null,
    }).find('crystal', 'deep_extractor');
    // Straight over the strip it would be east.
    expect(found).toMatchObject({ kind: 'hidden', direction: 'south-east' });
  });

  test('names a place with ore where the landing took the middle of a field', () => {
    const { world, search } = look(1, 1, { x: 94, y: 34 }, () => false);
    const middle = { x: 100, y: 45 };
    expect(world.distantDeposits.crystal).toContainEqual(middle);
    expect(world.depositAt(middle.x, middle.y)).not.toBe('crystal');
    const found = search.find('crystal', 'deep_extractor');
    if (found.kind !== 'here') throw new Error('Nothing found');
    expect(world.depositAt(found.at.x, found.at.y)).toBe('crystal');
    expect(Math.hypot(found.at.x - middle.x, found.at.y - middle.y)).toBeLessThan(9);
  });
});
