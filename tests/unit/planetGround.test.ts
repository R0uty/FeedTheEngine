import { expect, it } from 'vitest';
import { PlanetGround } from '../../src/game/planetGround';
import type { Tile } from '../../src/shared/building';
import type { WorldMap } from '../../src/world/generateWorld';
import { makeGrid } from '../../src/world/grid';

const SIZE = 8;
const LAVA = { x: 2, y: 2 };
const ORE = [
  { x: 1, y: 5 },
  { x: 6, y: 5 },
];
const isAt = (tiles: readonly Tile[], x: number, y: number) =>
  tiles.some((tile) => tile.x === x && tile.y === y);

const world = {
  grid: makeGrid(SIZE, SIZE, false),
  radius: SIZE,
  terrainAt: (x: number, y: number) =>
    x < 0 || y < 0 || x >= SIZE || y >= SIZE ? null : isAt([LAVA], x, y) ? 'lava' : 'ash',
  depositAt: (x: number, y: number) => (isAt(ORE, x, y) ? 'iron_ore' : null),
} as unknown as WorldMap;

const everywhere = () => true;

/** The grids by name, and whether a tile is darkened. */
function gridsOf(ground: PlanetGround) {
  const [lowest, borders, corruption, ore] = ground.layers.map(({ tiles }) => tiles);
  if (!lowest || !borders || !corruption || !ore) throw new Error('Layers are missing');
  const isDark = (x: number, y: number) => (ore.cells[y * SIZE + x] ?? 0) >> 15 === 1;
  return { lowest, borders, corruption, ore, isDark };
}

it('has a picture of the ground on every tile, and names the sheets of its scenery', () => {
  const ground = new PlanetGround(world, 'rime', everywhere);
  expect(ground.layers.map(({ sheet }) => sheet)).toEqual([
    'ground-rime.webp',
    'borders.png',
    'corruption.png',
    'deposits.png',
  ]);
  const { lowest } = gridsOf(ground);
  expect(lowest.cells.every((cell) => cell > 0)).toBe(true);
});

it('shows ore only where someone has been', () => {
  const ground = new PlanetGround(world, 'cinder', (x) => x < 4);
  const { ore } = gridsOf(ground);
  expect(ore.get(1, 5)).toBeGreaterThanOrEqual(0);
  expect(ore.get(6, 5)).toBe(-1);
  ground.reveal((x) => x < 6);
  expect(ore.get(6, 5)).toBe(-1);
  ground.reveal(everywhere);
  expect(ore.get(6, 5)).toBeGreaterThanOrEqual(0);
});

it('darkens the ore of empty fields as far as it was found, until they are filled again', () => {
  const ground = new PlanetGround(world, 'cinder', (x) => x < 4);
  const { ore, isDark } = gridsOf(ground);
  ground.showSpent({ revision: 0, isEmpty: everywhere }, 1);
  expect(isDark(1, 5)).toBe(false);
  ground.showSpent({ revision: 1, isEmpty: everywhere }, 1);
  expect(isDark(1, 5)).toBe(true);
  // What is found later is as empty, though the fields did not change.
  ground.reveal(everywhere);
  ground.showSpent({ revision: 1, isEmpty: everywhere }, 2);
  expect(isDark(6, 5)).toBe(true);
  const pictures = ore.get(1, 5);
  ground.showSpent({ revision: 2, isEmpty: () => false }, 2);
  expect([isDark(1, 5), isDark(6, 5)]).toEqual([false, false]);
  expect(ore.get(1, 5)).toBe(pictures);
  ground.showSpent(null, 3);
});

it('spreads corruption, but neither over lava nor beyond the map', () => {
  const ground = new PlanetGround(world, 'cinder', everywhere);
  const { corruption } = gridsOf(ground);
  const at = (key: string, tiles: Tile[]) => ({ key, tiles: () => tiles });
  // In a corner, so that it frays beyond the map, and beside the lava.
  ground.corrupt(
    at('a', [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]),
    0,
  );
  expect(corruption.get(0, 0)).toBe(0);
  expect(corruption.get(2, 1)).toBeGreaterThanOrEqual(64);
  expect(corruption.get(LAVA.x, LAVA.y)).toBe(-1);
  // It spreads slowly, so it is not looked at in every tick.
  ground.corrupt(at('b', []), 19);
  expect(corruption.get(0, 0)).toBe(0);
  ground.corrupt(at('b', []), 20);
  expect(corruption.cells.every((cell) => cell === 0)).toBe(true);
});
