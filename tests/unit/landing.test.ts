import { describe, expect, test } from 'vitest';
import type { Tile } from '../../src/shared/building';
import { LAVA, landOn, survey, type OreField } from '../../src/world/belt';
import type { Scar } from '../../src/world/generateWorld';
import { gridOf, squaredDistance } from '../../src/world/grid';
import { choosePlace, judge, LANDING_SAMPLE } from '../../src/world/landing';

const GRID = gridOf('belt');
const { width, height } = GRID;
/** On the meeting line, so that every rule has to look across it. */
const AT: Tile = { x: 0, y: 62 };

const field = (item: OreField['item'], east: number, south = 0): OreField => ({
  x: GRID.column(AT.x + east),
  y: AT.y + south,
  radius: 6,
  item,
});
const scar = (east: number): Scar => ({ x: GRID.column(2 * east, 2), y: 2 * AT.y + 1, tiles: 10 });

/** A planet made by hand: all land but for the given lava. Two of each deep field are 60 tiles away. */
function planetOf({
  lava = () => false,
  crystal = [field('crystal', 60), field('crystal', -60)],
  graves = [field('soul_essence', 60, 30), field('soul_essence', -60, 30)],
  scars = [],
}: {
  /** In tiles from `AT`. */
  lava?: (east: number, south: number) => boolean;
  crystal?: OreField[];
  graves?: OreField[];
  scars?: Scar[];
}) {
  const terrain = new Uint8Array(width * height);
  for (let key = 0; key < terrain.length; key++)
    if (lava(GRID.across(AT.x, key % width), Math.floor(key / width) - AT.y)) terrain[key] = LAVA;
  return survey({
    seed: 1,
    kind: 'ordinary',
    character: { terrain: 'plains', ore: 'even' },
    scars,
    terrain,
    fields: [...crystal, ...graves],
    startRadius: 4,
  });
}

const within = (reach: number) => (east: number, south: number) =>
  east ** 2 + south ** 2 <= reach ** 2;

describe('judging a place', () => {
  test('tells what it is like, and nothing else', () => {
    // No number and no direction: finding the ore is part of the game.
    expect(judge(planetOf({}), AT)).toStrictEqual({
      ok: true,
      crystal: 'far',
      graves: 'far',
      room: 'open',
      corruption: 'none',
    });
  });

  test('refuses rows too near a pole', () => {
    const planet = planetOf({});
    const verdict = (y: number) => judge(planet, { x: AT.x, y });
    for (const y of [-1, 0, 26, 97, 123, 124])
      expect(verdict(y)).toEqual({ ok: false, reason: 'near_pole' });
    // The ground beyond the edge does not hold the ore of that side, but most of it does.
    for (const y of [27, 96]) expect(verdict(y).ok).toBe(true);
  });

  test('refuses lava under any tile of the Engine', () => {
    const lavaAt = (x: number, y: number) =>
      judge(planetOf({ lava: (east, south) => east === x && south === y }), AT);
    for (const [x, y] of [
      [-4, -4],
      [3, -4],
      [-4, 3],
      [3, 3],
    ] as const)
      expect(lavaAt(x, y)).toEqual({ ok: false, reason: 'lava' });
    for (const [x, y] of [
      [-5, 0],
      [4, 0],
      [0, 4],
    ] as const)
      expect(lavaAt(x, y).ok).toBe(true);
  });

  test('refuses old corruption within 26 tiles, and tells of it within 48', () => {
    const verdict = (east: number) => judge(planetOf({ scars: [scar(east)] }), AT);
    expect(verdict(-25)).toEqual({ ok: false, reason: 'old_corruption' });
    expect(verdict(-26)).toMatchObject({ ok: true, corruption: 'near' });
    expect(verdict(47)).toMatchObject({ ok: true, corruption: 'near' });
    expect(verdict(48)).toMatchObject({ ok: true, corruption: 'none' });
  });

  test('refuses a place from which lava cuts off all but one field of a kind', () => {
    // A ring of lava with everything outside, but for what is given.
    const ring = (east: number, south: number) =>
      within(46)(east, south) && !within(44)(east, south);
    const near = (item: OreField['item']) => [field(item, 30, -30), field(item, -30, 30)];
    const far = (item: OreField['item']) => [field(item, 90, -30), field(item, -90, 30)];
    const verdict = (crystal: OreField[], graves: OreField[]) =>
      judge(planetOf({ lava: ring, crystal, graves }), AT);
    const graves = [field('soul_essence', 30, 30), field('soul_essence', -30, -30)];
    expect(verdict(near('crystal'), graves).ok).toBe(true);
    for (const crystal of [far('crystal'), [...near('crystal').slice(1), ...far('crystal')]])
      expect(verdict(crystal, graves)).toEqual({ ok: false, reason: 'cut_off' });
    expect(verdict(near('crystal'), far('soul_essence'))).toEqual({ ok: false, reason: 'cut_off' });
  });

  test('refuses a place without room for a first ore on every side', () => {
    const east = (x: number, y: number) => x >= 13 && x <= 32 && Math.abs(y) <= 15;
    expect(judge(planetOf({ lava: east }), AT)).toEqual({ ok: false, reason: 'no_room' });
    // Half of that side is enough.
    expect(judge(planetOf({ lava: (x, y) => east(x, y) && y > 0 }), AT).ok).toBe(true);
  });

  test('refuses crystal and mass graves under the Engine', () => {
    const verdict = (away: number) =>
      judge(planetOf({ crystal: [field('crystal', away), field('crystal', 90)] }), AT);
    expect(verdict(0)).toEqual({ ok: false, reason: 'no_room' });
    expect(verdict(10)).toEqual({ ok: false, reason: 'no_room' });
  });

  test('gives a distance to the nearest field in words', () => {
    const farthest = field('crystal', 150);
    const words = [
      [34, 'in_sight'],
      [35, 'near'],
      [50, 'near'],
      [51, 'far'],
      [80, 'far'],
      [81, 'very_far'],
    ] as const;
    for (const [away, word] of words) {
      const near = field('crystal', away);
      const graves = [field('soul_essence', -away), field('soul_essence', 150, 30)];
      const planet = planetOf({ crystal: [farthest, near], graves });
      expect(judge(planet, AT)).toMatchObject({ ok: true, crystal: word, graves: word });
    }
  });

  test('says nothing of a nearer field that lava cuts off', () => {
    const island = (east: number, south: number) => {
      const isIn = (reach: number) => within(reach)(east - 45, south);
      return isIn(10) && !isIn(7);
    };
    const crystal = [field('crystal', 45), field('crystal', 90), field('crystal', -90)];
    expect(judge(planetOf({ crystal }), AT)).toMatchObject({ crystal: 'near' });
    expect(judge(planetOf({ crystal, lava: island }), AT)).toMatchObject({ crystal: 'very_far' });
  });

  test('gives the room by the share of land within 32 tiles', () => {
    // Of 3,209 tiles, beyond all that the start needs.
    const inReach = Array.from({ length: 65 ** 2 }, (_, i) => [
      (i % 65) - 32,
      Math.floor(i / 65) - 32,
    ])
      .filter(([x = 0, y = 0]) => within(32)(x, y))
      .sort(([ax = 0, ay = 0], [bx = 0, by = 0]) => bx ** 2 + by ** 2 - ax ** 2 - ay ** 2);
    const room = (share: number) => {
      const gone = new Set(
        inReach.slice(0, Math.floor(share * inReach.length)).map((tile) => tile.join()),
      );
      // One way out, so that nothing is cut off.
      const verdict = judge(
        planetOf({ lava: (east, south) => gone.has([east, south].join()) && south !== 0 }),
        AT,
      );
      return verdict.ok ? verdict.room : verdict.reason;
    };
    expect(room(0)).toBe('open');
    expect(room(0.05)).toBe('open');
    expect(room(0.06)).toBe('some_lava');
    expect(room(0.2)).toBe('some_lava');
    expect(room(0.22)).toBe('tight');
  });

  test('allows only places where a landing finds everything', () => {
    const lava = (east: number, south: number) => (east * 7 + south * 13) % 61 === 0;
    const planet = planetOf({ lava });
    let allowed = 0;
    for (const at of LANDING_SAMPLE.places) {
      const isWhole = Object.keys(landOn(planet, at).startDeposits).length === 4;
      if (judge(planet, at).ok) {
        allowed++;
        expect(isWhole).toBe(true);
      }
    }
    expect(allowed).toBeGreaterThan(50);
  });
});

describe('choosing a place for the player', () => {
  const distance = (at: Tile, to: Tile) => Math.sqrt(squaredDistance(GRID, at, to));
  const deep = {
    crystal: [field('crystal', 0, -30), field('crystal', 190, -30)],
    graves: [field('soul_essence', 0, 30), field('soul_essence', 190, 30)],
  };

  test('takes the one with the shortest ways to crystal and graves', () => {
    const planet = planetOf(deep);
    const sum = (at: Tile) =>
      Math.min(...deep.crystal.map((to) => distance(at, to))) +
      Math.min(...deep.graves.map((to) => distance(at, to)));
    const chosen = sum(choosePlace(planet));
    for (const at of LANDING_SAMPLE.places)
      if (judge(planet, at).ok) expect(sum(at)).toBeGreaterThanOrEqual(chosen);
  });

  /**
   * All lava, but for two places to land and a way around the planet between them. The first has the
   * shorter ways, the second lies 188 tiles east of it.
   */
  const twoPlaces = (first: 'open' | 'tight', second: 'open' | 'tight') => ({
    lava: (east: number, south: number) => {
      const isLandAt = (from: number, room: 'open' | 'tight') => {
        const [x, y] = [GRID.across(from, east), south];
        if (room === 'open') return within(38)(x, y);
        const [near, far] = [Math.abs(x), Math.abs(y)].sort((a, b) => a - b);
        return (near ?? 0) <= 9 || (far ?? 0) <= 12 ? within(36)(x, y) : false;
      };
      return !(isLandAt(2, first) || isLandAt(190, second) || Math.abs(south) <= 6);
    },
    crystal: [field('crystal', 2 + 45), field('crystal', 190 + 55)],
    graves: [field('soul_essence', 2 - 45), field('soul_essence', 190 - 55)],
  });
  const isFirst = (at: Tile) => Math.abs(GRID.across(at.x, 2)) < 20;

  test('goes further for room', () => {
    const alike = planetOf(twoPlaces('open', 'open'));
    expect(isFirst(choosePlace(alike))).toBe(true);
    const planet = planetOf(twoPlaces('tight', 'open'));
    expect(judge(planet, { x: 2, y: 62 })).toMatchObject({ ok: true, room: 'tight' });
    const at = choosePlace(planet);
    expect(isFirst(at)).toBe(false);
    expect(judge(planet, at)).not.toMatchObject({ room: 'tight' });
  });

  test('gives up room before clean ground', () => {
    const scars = [scar(-38), scar(42)];
    const planet = planetOf({ ...twoPlaces('open', 'tight'), scars });
    expect(judge(planet, { x: 2, y: 62 })).toMatchObject({ room: 'open', corruption: 'near' });
    const at = choosePlace(planet);
    expect(isFirst(at)).toBe(false);
    expect(judge(planet, at)).toMatchObject({ ok: true, room: 'tight', corruption: 'none' });
  });

  test('takes corrupted ground rather than a very long way', () => {
    const planet = planetOf({
      ...twoPlaces('open', 'open'),
      crystal: [field('crystal', 2 + 45), field('crystal', 2 + 62)],
      graves: [field('soul_essence', 2 - 45), field('soul_essence', 2 - 62)],
      scars: [scar(-31), scar(35)],
    });
    expect(judge(planet, { x: 190, y: 62 })).toMatchObject({ ok: true, crystal: 'very_far' });
    const at = choosePlace(planet);
    expect(isFirst(at)).toBe(true);
    expect(judge(planet, at)).toMatchObject({ ok: true, corruption: 'near' });
  });

  test('gives some tile even where nothing is allowed', () => {
    const planet = planetOf({ lava: () => true });
    const at = choosePlace(planet);
    expect(GRID.key(at.x, at.y)).toBeGreaterThanOrEqual(0);
    expect(judge(planet, at)).toEqual({ ok: false, reason: 'lava' });
  });
});
