import { describe, expect, test } from 'vitest';
import { BASIC_DEPOSITS } from '../../src/data/resources';
import { generateWorld, type WorldMap } from '../../src/world/generateWorld';

const CENTRE = 128;
const seeds = Array.from({ length: 25 }, (_, i) => i * 7919);

function* tilesNearCentre(world: WorldMap, radius: number) {
  for (let y = CENTRE - radius; y <= CENTRE + radius; y++) {
    for (let x = CENTRE - radius; x <= CENTRE + radius; x++) {
      if ((x - CENTRE) ** 2 + (y - CENTRE) ** 2 <= radius ** 2) {
        yield { terrain: world.terrainAt(x, y), deposit: world.depositAt(x, y), x, y };
      }
    }
  }
}

describe('generateWorld', () => {
  test('gives the same map for the same seed and another for another seed', () => {
    const describeMap = (world: WorldMap) => {
      const rows: string[] = [];
      for (let y = 0; y < world.grid.height; y++)
        for (let x = 0; x < world.grid.width; x++)
          rows.push(`${world.terrainAt(x, y)}${world.depositAt(x, y)}`);
      return rows.join();
    };
    const first = describeMap(generateWorld(5));
    expect(describeMap(generateWorld(5))).toBe(first);
    expect(describeMap(generateWorld(6))).not.toBe(first);
  });

  test('is 256 tiles square and has nothing outside', () => {
    const world = generateWorld(1);
    expect(world.grid.width).toBe(256);
    expect(world.terrainAt(255, 255)).not.toBeNull();
    expect(world.terrainAt(256, 0)).toBeNull();
    expect(world.terrainAt(0, -1)).toBeNull();
    expect(world.depositAt(-1, 0)).toBeNull();
  });

  test.each(seeds)('seed %i has a playable starting area', (seed) => {
    const world = generateWorld(seed);
    const found = new Set<string>();
    for (const { terrain, deposit, x, y } of tilesNearCentre(world, 30)) {
      expect(terrain).not.toBe('lava');
      const roomForExtractor =
        deposit !== null &&
        world.depositAt(x + 1, y) === deposit &&
        world.depositAt(x, y + 1) === deposit &&
        world.depositAt(x + 1, y + 1) === deposit;
      if (roomForExtractor) found.add(deposit);
    }
    expect([...found].sort()).toEqual([...BASIC_DEPOSITS].sort());
    // Room for the Core and the Engine.
    for (const { deposit } of tilesNearCentre(world, 12)) expect(deposit).toBeNull();
  });

  test('has lava elsewhere, never under a deposit', () => {
    const world = generateWorld(1);
    let lava = 0;
    for (let y = 0; y < world.grid.height; y++)
      for (let x = 0; x < world.grid.width; x++)
        if (world.terrainAt(x, y) === 'lava') {
          lava++;
          expect(world.depositAt(x, y)).toBeNull();
        }
    expect(lava).toBeGreaterThan(500);
  });

  test.each(
    seeds.flatMap((seed) => [
      [seed, 'crystal', 40, 60] as const,
      [seed, 'soul_essence', 60, 90] as const,
    ]),
  )('seed %i has %s on two sides, reachable over land', (seed, resource, near, far) => {
    const world = generateWorld(seed);
    const reached = new Set<number>();
    const open = [[CENTRE, CENTRE - 10]];
    for (let tile = open.pop(); tile; tile = open.pop()) {
      const [x = 0, y = 0] = tile;
      const key = y * world.grid.width + x;
      const terrain = world.terrainAt(x, y);
      if (terrain === null || terrain === 'lava' || reached.has(key)) continue;
      reached.add(key);
      open.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    const sites = world.distantDeposits[resource];
    expect(sites).toHaveLength(2);
    const [a, b] = sites;
    for (const { x, y } of sites) {
      expect(reached).toContain(y * world.grid.width + x);
      const distance = Math.hypot(x - CENTRE, y - CENTRE);
      expect(distance).toBeGreaterThanOrEqual(near);
      expect(distance).toBeLessThanOrEqual(far);
      // Room for a Deep Extractor.
      for (let i = 0; i < 9; i++)
        expect(world.depositAt(x - 1 + (i % 3), y - 1 + Math.floor(i / 3))).toBe(resource);
    }
    expect(Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0))).toBeGreaterThan(60);
  });
});
