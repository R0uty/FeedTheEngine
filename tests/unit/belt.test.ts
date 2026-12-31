import { describe, expect, test } from 'vitest';
import { landingShare } from '../../src/data/landing';
import { BASIC_DEPOSITS } from '../../src/data/resources';
import type { Tile } from '../../src/shared/building';
import { PLANET_KINDS, type PlanetKind } from '../../src/shared/planet';
import { landOn, makePlanet, searchPlanet, type BeltPlanet } from '../../src/world/belt';
import { FieldMap } from '../../src/world/fields';
import { generateWorld, type WorldMap } from '../../src/world/generateWorld';
import { gridOf, squaredDistance } from '../../src/world/grid';
import { choosePlace, countAllowed, judge, LANDING_SAMPLE } from '../../src/world/landing';
import { periodicNoise } from '../../src/world/noise';

const GRID = gridOf('belt');
const { width, height } = GRID;
const keys = Array.from({ length: width * height }, (_, key) => key);
const tileOf = (key: number): Tile => ({ x: key % width, y: Math.floor(key / width) });
/** Some of each kind. */
const planets = PLANET_KINDS.flatMap((kind, i) =>
  [1, 2, 3, 4].map((n): [PlanetKind, number] => [kind, n * 7919 + i]),
);
const away = (a: Tile, b: Tile) => Math.sqrt(squaredDistance(GRID, a, b));

const groundOf = (planet: BeltPlanet) =>
  keys.map((key) => planet.terrainAt(tileOf(key).x, tileOf(key).y)).join();
const oreOf = (world: WorldMap) =>
  keys.map((key) => world.depositAt(tileOf(key).x, tileOf(key).y) ?? '').join();
/** Allowed places all over the planet. */
const places = (planet: BeltPlanet, count: number) => {
  const allowed = LANDING_SAMPLE.places.filter((at) => judge(planet, at).ok);
  return Array.from({ length: count }, (_, i) => {
    const at = allowed[Math.floor((i * allowed.length) / count)];
    if (!at) throw new Error('No place');
    return at;
  });
};

/** All tiles that can be reached over land. */
function landFrom(planet: BeltPlanet, from: Tile): Set<number> {
  const reached = new Set<number>();
  const open = [from];
  for (let tile = open.pop(); tile; tile = open.pop()) {
    const { x, y } = tile;
    const key = GRID.key(x, y);
    if (reached.has(key) || [null, 'lava'].includes(planet.terrainAt(x, y))) continue;
    reached.add(key);
    open.push({ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 });
  }
  return reached;
}

test('noise goes on across the meeting line without a jump', () => {
  for (const scale of [8, 12, 24, 32])
    for (let y = 0; y < height; y++) {
      const at = (x: number) => periodicNoise(5, x, y, scale, width);
      expect(at(width)).toBe(at(0));
      // Between two tiles it never changes faster than this.
      expect(Math.abs(at(width - 1) - at(0))).toBeLessThanOrEqual(1.5 / scale);
    }
});

describe('a planet on a belt', () => {
  test('is the same for the same number and kind, and another for others', () => {
    const [ground, ore] = [
      groundOf,
      (planet: BeltPlanet) => oreOf(landOn(planet, { x: 9, y: 50 })),
    ];
    const planet = makePlanet(5, 'rich');
    expect(makePlanet(5, 'rich')).toBe(planet);
    for (let seed = 100; seed < 112; seed++) makePlanet(seed, 'quiet');
    const again = makePlanet(5, 'rich');
    // It was forgotten, and made anew.
    expect(again).not.toBe(planet);
    expect([ground(again), ore(again), again.scars]).toEqual([
      ground(planet),
      ore(planet),
      planet.scars,
    ]);
    expect(ground(makePlanet(6, 'rich'))).not.toBe(ground(planet));
    expect(ore(makePlanet(5, 'burial'))).not.toBe(ore(planet));
  });

  test.each(planets)(
    'of the kind %s, number %i, has lava along both edges, and nothing beyond them',
    (kind, seed) => {
      const planet = makePlanet(seed, kind);
      for (let x = 0; x < width; x++) {
        for (const y of [0, 1, 2, height - 3, height - 2, height - 1])
          expect(planet.terrainAt(x, y)).toBe('lava');
        for (const y of [-1, height]) expect(planet.terrainAt(x, y)).toBeNull();
        expect(planet.terrainAt(x - width, 50)).toBe(planet.terrainAt(x, 50));
      }
    },
  );

  test.each(planets)('of the kind %s, number %i, holds its fields and scars', (kind, seed) => {
    const planet = makePlanet(seed, kind);
    const world = landOn(planet, choosePlace(planet));
    const { crystal, soul_essence: graves, still_iron: still } = world.distantDeposits;
    expect(crystal).toHaveLength(['crystal', 'scarred'].includes(kind) ? 8 : 4);
    expect(graves).toHaveLength(['burial', 'scarred'].includes(kind) ? 8 : 4);
    expect(still).toHaveLength(0);
    const deep = [...crystal, ...graves];
    for (const [i, a] of deep.entries())
      for (const b of deep.slice(i + 1)) expect(away(a, b)).toBeGreaterThanOrEqual(16);
    // One in each equal part of the ring, so there is no long way without any.
    for (const some of [crystal, graves]) {
      const columns = some.map(({ x }) => x).sort((a, b) => a - b);
      const part = width / some.length;
      columns.forEach((x, i) => {
        const gap = GRID.column((columns[(i + 1) % columns.length] ?? 0) - x);
        expect(gap).toBeGreaterThan(part / 2);
        expect(gap).toBeLessThan(1.5 * part);
      });
    }
    const fields = new FieldMap(world);
    for (const { x, y } of deep) expect(fields.at(x, y)?.tiles).toBeGreaterThan(70);

    expect(world.scars).toHaveLength(['rich', 'scarred'].includes(kind) ? 6 : 0);
    for (const [i, scar] of world.scars.entries()) {
      expect(scar.x % 2).toBe(0);
      expect(scar.y % 2).toBe(1);
      expect(scar.x).toBe(GRID.column(scar.x, 2));
      expect(scar.y / 2).toBeGreaterThan(scar.tiles);
      expect(scar.y / 2).toBeLessThan(height - scar.tiles);
      for (const other of world.scars.slice(i + 1))
        expect(squaredDistance(GRID, scar, other, 2)).toBeGreaterThanOrEqual(64 ** 2);
    }
    // Enough of each basic ore, wherever the player goes.
    for (const item of BASIC_DEPOSITS)
      expect(fields.all.filter((field) => field.item === item).length).toBeGreaterThanOrEqual(3);
  });

  test('is found even if no arrangement offers enough places, and is the best of them', () => {
    // Its first arrangement offers less than its kind asks for.
    const [seed, kind] = [36, 'scarred'] as const;
    const first = countAllowed(searchPlanet(seed, kind, 0));
    const enough = countAllowed(makePlanet(seed, kind));
    expect(first).toBeLessThan(enough);
    const planet = searchPlanet(seed, kind, 1);
    expect(countAllowed(planet)).toBeGreaterThanOrEqual(enough);
    expect(judge(planet, choosePlace(planet)).ok).toBe(true);
  });

  test('stops counting its places only once the answer is known', () => {
    const planet = makePlanet(7919, 'ordinary');
    const all = countAllowed(planet);
    expect(countAllowed(planet, all)).toBe(all);
    expect(countAllowed(planet, all + 1)).toBeLessThan(all + 1);
    expect(countAllowed(planet, 10)).toBe(10);
  });

  test('offers the share that its kind asks for', () => {
    for (const [kind, seed] of planets) {
      const allowed = LANDING_SAMPLE.places.filter((at) => judge(makePlanet(seed, kind), at).ok);
      expect(allowed.length / ((width * height) / 16)).toBeGreaterThanOrEqual(landingShare(kind));
      expect(countAllowed(makePlanet(seed, kind))).toBe(allowed.length);
    }
  });
});

describe('landing', () => {
  test('changes nothing about the ground', () => {
    const planet = makePlanet(7919, 'scarred');
    const before = groundOf(planet);
    for (const at of places(planet, 10)) {
      const world = landOn(planet, at);
      expect(keys.map((key) => world.terrainAt(tileOf(key).x, tileOf(key).y)).join()).toBe(before);
    }
    expect(groundOf(planet)).toBe(before);
  });

  test.each(planets)(
    'on the kind %s, number %i, lays one first ore on each side, and all that is needed can be reached',
    (kind, seed) => {
      const planet = makePlanet(seed, kind);
      for (const at of places(planet, 6)) {
        const world = landOn(planet, at);
        const land = landFrom(planet, at);
        const fields = new FieldMap(world);
        expect(world.start).toEqual(at);

        const sides = BASIC_DEPOSITS.map((item) => {
          const site = world.startDeposits[item];
          if (!site) throw new Error(`No ${item}`);
          expect(site.x).toBe(GRID.column(site.x));
          const [east, south] = [GRID.across(at.x, site.x), site.y - at.y];
          const [out, aside] = [Math.abs(east), Math.abs(south)].sort((a, b) => b - a);
          expect(out).toBeGreaterThanOrEqual(item === 'iron_ore' ? 17 : 18);
          expect(out).toBeLessThanOrEqual(item === 'iron_ore' ? 20 : 27);
          expect(aside).toBeLessThanOrEqual(item === 'iron_ore' ? 6 : 9);
          expect(fields.at(site.x, site.y)?.item).toBe(item);
          expect(land).toContain(GRID.key(site.x, site.y));
          // At least 90% of it lies where it can be reached.
          const { startRadius: radius, ragged } = planet;
          const tiles = keys.filter((key) => {
            const far = squaredDistance(GRID, site, tileOf(key));
            return far <= radius ** 2 * (ragged[key] ?? 0);
          });
          const firm = tiles.filter((key) => land.has(key)).length;
          expect(firm / tiles.length).toBeGreaterThanOrEqual(0.9);
          return Math.abs(east) > Math.abs(south) ? (east > 0 ? 'e' : 'w') : south > 0 ? 's' : 'n';
        });
        expect(sides.sort()).toEqual(['e', 'n', 's', 'w']);

        const { engineSite, coreSite, startDeposits, distantDeposits } = world;
        expect(engineSite).toEqual({ x: GRID.column(at.x - 4), y: at.y - 4 });
        expect(coreSite.x).toBe(GRID.column(coreSite.x));
        // On the side of the iron.
        const core = { x: coreSite.x + 2, y: coreSite.y + 2 };
        expect(away(core, startDeposits.iron_ore ?? at)).toBeLessThan(18);
        for (const [site, size] of [[engineSite, 8] as const, [coreSite, 4] as const])
          for (let i = 0; i < size ** 2; i++) {
            const [x, y] = [site.x + (i % size), site.y + Math.floor(i / size)];
            expect(land).toContain(GRID.key(x, y));
            expect(world.depositAt(x, y)).toBeNull();
          }

        for (const middles of [distantDeposits.crystal, distantDeposits.soul_essence])
          expect(
            middles.filter(({ x, y }) => land.has(GRID.key(x, y))).length,
          ).toBeGreaterThanOrEqual(2);
        for (const { x, y, tiles } of planet.scars)
          expect(
            squaredDistance(GRID, { x: 2 * at.x, y: 2 * at.y }, { x, y }, 2),
            `${tiles}`,
          ).toBeGreaterThanOrEqual(52 ** 2);
      }
    },
  );

  test('leaves out just the basic fields whose middle lies within 48 tiles', () => {
    const planet = makePlanet(7920, 'rich');
    const [a, b] = places(planet, 2).map((at) => landOn(planet, at));
    if (!a || !b) throw new Error('No places');
    let kept = 0;
    for (const { x, y, item } of planet.fields) {
      const isDeep = item === 'crystal' || item === 'soul_essence';
      for (const world of [a, b]) {
        const isLeft = isDeep || away(world.start, { x, y }) > 48;
        if (isLeft) kept++;
        expect(world.depositAt(x, y)).toBe(isLeft ? item : null);
      }
    }
    expect(kept).toBeLessThan(2 * planet.fields.length);
  });

  test('never puts ore on lava', () => {
    for (const [kind, seed] of planets) {
      const planet = makePlanet(seed, kind);
      for (const at of places(planet, 2)) {
        const world = landOn(planet, at);
        for (const key of keys) {
          const { x, y } = tileOf(key);
          if (world.terrainAt(x, y) === 'lava') expect(world.depositAt(x, y)).toBeNull();
        }
      }
    }
  });

  test('never fails, not even where it is not allowed', () => {
    const planet = makePlanet(7919, 'ordinary');
    let without = 0;
    for (let y = 0; y < height; y += 9)
      for (let x = 0; x < width; x += 31) {
        const world = landOn(planet, { x, y });
        expect(world.start).toEqual({ x, y });
        if (Object.keys(world.startDeposits).length < 4) {
          without++;
          expect(judge(planet, { x, y }).ok).toBe(false);
        }
      }
    expect(without).toBeGreaterThan(0);
  });

  test('takes any name of a column', () => {
    const planet = makePlanet(7919, 'ordinary');
    const at = choosePlace(planet);
    const far = { x: at.x - width, y: at.y };
    expect(oreOf(landOn(planet, far))).toBe(oreOf(landOn(planet, at)));
    expect(landOn(planet, far).start).toEqual(at);
    expect(judge(planet, far)).toEqual(judge(planet, at));
  });
});

test('generateWorld lands on a belt, and needs to know where', () => {
  const planet = makePlanet(3, 'crystal');
  const at = choosePlace(planet);
  const world = generateWorld(3, 'home', 'belt', 'crystal', at);
  expect(world.kind).toBe('crystal');
  expect(oreOf(world)).toBe(oreOf(landOn(planet, at)));
  expect(() => generateWorld(3, 'home', 'belt', 'crystal')).toThrow('place to land');
  expect(() => generateWorld(3, 'frozen', 'belt', 'crystal', at)).toThrow('Rime');
});
