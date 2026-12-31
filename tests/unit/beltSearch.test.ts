import { describe, expect, test } from 'vitest';
import { FIELD } from '../../src/data/journey';
import { KINDS } from '../../src/data/kinds';
import type { ItemId } from '../../src/shared/items';
import type { Tile } from '../../src/shared/building';
import { Fields } from '../../src/simulation/fields';
import { Search } from '../../src/simulation/search';
import { landOn, makePlanet } from '../../src/world/belt';
import { FieldMap } from '../../src/world/fields';
import { makeSystem } from '../../src/world/system';

/** What the search says on a real planet with nothing built and everything in sight. */
function look(system: number, planet: number, at: Tile, isEmpty: (inReach: boolean) => boolean) {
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
    isSeen: () => true,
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
