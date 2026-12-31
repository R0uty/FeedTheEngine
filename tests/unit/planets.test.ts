import { describe, expect, test } from 'vitest';
import { WorldCamera } from '../../src/game/camera';
import { startView } from '../../src/game/startView';
import { TILE_SIZE } from '../../src/shared/grid';
import { Simulation } from '../../src/simulation/simulation';
import { lookOf } from '../../src/world/character';
import { ORE_KINDS, TERRAIN_KINDS } from '../../src/shared/planet';
import { generateWorld, type WorldMap } from '../../src/world/generateWorld';
import { planBeltLine } from '../../src/world/beltLine';
import { footprint } from '../../src/world/placement';

// The round planets of new games. The square maps of older ones are in world.test.ts.

const CENTRE = 128;
/** Spread over all planet numbers a player can get. */
const numbers = Array.from({ length: 60 }, (_, i) => 1 + ((i * 611_953) % 999_999));
const DEADLY = ['lava', 'chasm', null];

const distance = ({ x, y }: { x: number; y: number }) => Math.hypot(x - CENTRE, y - CENTRE);

function landFrom(world: WorldMap, x: number, y: number): Set<number> {
  const reached = new Set<number>();
  const open = [[x, y]];
  for (let tile = open.pop(); tile; tile = open.pop()) {
    const [tx = 0, ty = 0] = tile;
    const key = ty * world.grid.width + tx;
    if (reached.has(key) || DEADLY.includes(world.terrainAt(tx, ty))) continue;
    reached.add(key);
    open.push([tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]);
  }
  return reached;
}

/** Whether a Maw fits somewhere on the deposit around this tile. */
function mawFits(world: WorldMap, site: { x: number; y: number }): boolean {
  const kind = world.depositAt(site.x, site.y);
  for (let y = site.y - 6; y <= site.y + 2; y++)
    for (let x = site.x - 6; x <= site.x + 2; x++)
      if (
        kind &&
        footprint({ type: 'maw', x, y, rotation: 0 }).every(
          (tile) => world.depositAt(tile.x, tile.y) === kind,
        )
      )
        return true;
  return false;
}

const textOf = (world: WorldMap) =>
  Array.from({ length: world.grid.width ** 2 }, (_, i) =>
    [
      world.terrainAt(i % world.grid.width, i >> 8),
      world.depositAt(i % world.grid.width, i >> 8),
    ].join(),
  ).join();

describe.each(['home', 'frozen'] as const)('a round planet, %s', (planet) => {
  test('is the same for the same number and another for another', () => {
    expect(textOf(generateWorld(5, planet, 'round'))).toBe(
      textOf(generateWorld(5, planet, 'round')),
    );
    expect(textOf(generateWorld(5, planet, 'round'))).not.toBe(
      textOf(generateWorld(6, planet, 'round')),
    );
  });

  test('is round, with firm ground along its edge and nothing beyond it', () => {
    for (const number of numbers.slice(0, 12)) {
      const world = generateWorld(number, planet, 'round');
      for (let y = 0; y < world.grid.height; y++)
        for (let x = 0; x < world.grid.width; x++) {
          const away = Math.hypot(x + 0.5 - CENTRE, y + 0.5 - CENTRE);
          const terrain = world.terrainAt(x, y);
          if (away > world.radius) {
            expect(terrain).toBeNull();
            expect(world.depositAt(x, y)).toBeNull();
          } else expect(terrain).not.toBeNull();
          if (away <= world.radius && away > world.radius - 2)
            expect(DEADLY).not.toContain(terrain);
        }
    }
  });

  test('has everything within reach over land, with room for a Maw on it', () => {
    for (const number of numbers) {
      const world = generateWorld(number, planet, 'round');
      const land = landFrom(world, CENTRE, CENTRE);
      const sites = [
        ...Object.values(world.startDeposits),
        ...Object.values(world.distantDeposits).flat(),
      ];
      expect(sites).toHaveLength(planet === 'home' ? 8 : 4);
      for (const { x, y } of planet === 'home' ? sites : sites.slice(0, 3)) {
        expect(land, `planet ${number}`).toContain(y * world.grid.width + x);
        expect(mawFits(world, { x, y }), `planet ${number}`).toBe(true);
      }
      // Room to stand and to begin.
      for (let y = CENTRE - 30; y < CENTRE + 30; y++)
        for (let x = CENTRE - 30; x < CENTRE + 30; x++) {
          if (distance({ x, y }) > 30) continue;
          expect(DEADLY).not.toContain(world.terrainAt(x, y));
          if (distance({ x, y }) < 11.5) expect(world.depositAt(x, y)).toBeNull();
        }
    }
  });
});

test('every basic ore has room for several Maws', () => {
  for (const number of numbers) {
    const world = generateWorld(number, 'home', 'round');
    const room: Record<string, number> = {};
    const taken = new Set<string>();
    for (let y = 0; y < world.grid.height; y++)
      for (let x = 0; x < world.grid.width; x++) {
        const kind = world.depositAt(x, y);
        if (!kind) continue;
        const tiles = footprint({ type: 'maw', x, y, rotation: 0 });
        if (tiles.some((t) => world.depositAt(t.x, t.y) !== kind || taken.has(`${t.x},${t.y}`)))
          continue;
        for (const tile of tiles) taken.add(`${tile.x},${tile.y}`);
        room[kind] = (room[kind] ?? 0) + 1;
      }
    for (const ore of ['iron_ore', 'copper_ore', 'coal', 'stone'])
      expect(room[ore] ?? 0, `${ore} on planet ${number}`).toBeGreaterThanOrEqual(4);
  }
});

describe('the start on a round planet', () => {
  test.each(numbers.slice(0, 30))('planet %i shows the Engine, the Core and iron', (number) => {
    const world = generateWorld(number, 'home', 'round');
    const camera = new WorldCamera(world.grid.width * TILE_SIZE, startView(world));
    camera.resize(1024, 720);
    const from = camera.toWorld(0, 56);
    const to = camera.toWorld(1024, 720 - 58);
    const seen = { engine: 0, core: 0, iron: 0 };
    for (let y = Math.ceil(from.y / TILE_SIZE); y + 1 < to.y / TILE_SIZE; y++)
      for (let x = Math.ceil(from.x / TILE_SIZE); x + 1 < to.x / TILE_SIZE; x++) {
        const within = (site: { x: number; y: number }, size: number) =>
          x >= site.x && x < site.x + size && y >= site.y && y < site.y + size;
        if (within(world.engineSite, 8)) seen.engine++;
        if (within(world.coreSite, 4)) seen.core++;
        if (
          footprint({ type: 'extractor', x, y, rotation: 0 }).every(
            (tile) => world.depositAt(tile.x, tile.y) === 'iron_ore',
          )
        )
          seen.iron++;
      }
    expect(seen.engine).toBeGreaterThanOrEqual(16);
    expect(seen.core).toBeGreaterThanOrEqual(4);
    expect(seen.iron).toBeGreaterThanOrEqual(4);
  });

  test('the starting stock pays for a line from the iron, and from the stone, to the Core', () => {
    for (const number of numbers) {
      const world = generateWorld(number, 'home', 'round');
      const core = { x: world.coreSite.x + 2, y: world.coreSite.y + 2 };
      const cost = (['iron_ore', 'stone'] as const).map((ore) => {
        const site = world.startDeposits[ore];
        if (!site) throw new Error(`No ${ore}`);
        const belt = [false, true]
          .map((flip) => planBeltLine(site, core, 0, flip, world.grid))
          .find((line) =>
            line.every(({ x, y }) => {
              const { engineSite: engine } = world;
              const onEngine =
                x >= engine.x && x < engine.x + 8 && y >= engine.y && y < engine.y + 8;
              return !onEngine && !DEADLY.includes(world.terrainAt(x, y));
            }),
          );
        if (!belt) throw new Error(`No way for ${ore} on planet ${number}`);
        // An extractor costs 10 plates, and each conveyor one.
        return belt.length + 10;
      });
      expect((cost[0] ?? 0) + (cost[1] ?? 0), `planet ${number}`).toBeLessThanOrEqual(100);
    }
  });
});

test('planets come in every kind of ground and ore, and these look different', () => {
  const kinds = new Map<string, number>();
  const lava: Record<string, number[]> = {};
  for (const number of numbers) {
    const world = generateWorld(number, 'home', 'round');
    const { terrain, ore } = world.character;
    for (const kind of [terrain, ore]) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    const tiles = Array.from({ length: world.grid.width ** 2 }, (_, i) =>
      world.terrainAt(i % 256, i >> 8),
    );
    const share = tiles.filter((t) => t === 'lava').length / tiles.filter(Boolean).length;
    (lava[terrain] ??= []).push(share);
  }
  for (const kind of [...TERRAIN_KINDS, ...ORE_KINDS]) expect(kinds.get(kind)).toBeGreaterThan(3);
  const mean = (list: number[] = []) => list.reduce((a, b) => a + b, 0) / list.length;
  expect(mean(lava.seas)).toBeGreaterThan(2 * mean(lava.plains));
  expect(mean(lava.highlands)).toBeLessThan(0.06);
});

test('about half of all numbers are green, and nothing else about the planet depends on it', () => {
  const numbers = Array.from({ length: 4000 }, (_, i) => i + 1);
  const green = numbers.filter((seed) => lookOf(seed) === 'green').length;
  expect(green).toBeGreaterThan(1850);
  expect(green).toBeLessThan(2150);
  for (const seed of [2, 4, 7]) expect(lookOf(seed)).toBe(seed === 4 ? 'cinder' : 'green');
  // Games on the old square map, as tests and benchmarks play them, are never green.
  expect(new Simulation(7).state.look).toBe('cinder');
});
