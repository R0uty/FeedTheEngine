import { PARTS_PER_TILE } from '../../src/data/corruption';
import { BUILDINGS } from '../../src/data/buildings';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ENGINE_STAGES } from '../../src/data/engine';
import { BLOBS, corruptionTiles, groundLayers, scarredTiles } from '../../src/game/ground';
import { sceneryOf } from '../../src/game/scenery';
import { ITEM_IDS } from '../../src/shared/items';
import { TECHNOLOGY_IDS } from '../../src/shared/technology';
import { Ground, oldCorruption } from '../../src/simulation/corruption';
import { makePlanet } from '../../src/world/belt';
import { generateWorld, type Terrain, type WorldMap } from '../../src/world/generateWorld';
import { gridOf, makeGrid } from '../../src/world/grid';
import { RAISED } from '../../tools/art/heights';

/** A map of 3 x 3 tiles from letters: a for ash, r for rock, l for lava, s for snow, i for ice, c for chasm. */
function tiny(...rows: string[]): WorldMap {
  const kinds: Record<string, Terrain> = {
    a: 'ash',
    r: 'rock',
    l: 'lava',
    s: 'snow',
    i: 'ice',
    c: 'chasm',
  };
  return {
    ...generateWorld(1),
    planet: /[sic]/.test(rows.join('')) ? 'frozen' : 'home',
    grid: makeGrid(3, 3, false),
    terrainAt: (x, y) => kinds[rows[y]?.[x] ?? ''] ?? null,
    depositAt: () => null,
  };
}
const layers = (...rows: string[]) => {
  const world = tiny(...rows);
  return groundLayers(world, sceneryOf(world.planet, 'cinder'));
};
const middle = (...rows: string[]) => layers(...rows).borders[1]?.[1] ?? -9;

describe('borders of the ground', () => {
  test('there are 46 ways to border on something', () => {
    expect(BLOBS).toHaveLength(46);
  });

  test('none inside a kind of ground, or at the edge of the map', () => {
    expect(middle('aaa', 'aaa', 'aaa')).toBe(-1);
    expect(middle('lll', 'lll', 'lll')).toBe(-1);
    expect(layers('rrr', 'rrr', 'rrr').borders.flat()).toEqual(Array(9).fill(-1));
  });

  test('rock leaves rubble on ash, and lava has a bank and lights what lies beside it', () => {
    const [north] = [BLOBS.indexOf(1)];
    expect(middle('aaa', 'rrr', 'rrr')).toBe(-1);
    expect(middle('rrr', 'aaa', 'aaa')).toBe(1 + north);
    expect(middle('rrr', 'lll', 'lll')).toBe(1 + 46 + north);
    expect(middle('lll', 'aaa', 'aaa')).toBe(1 + 92 + north);
  });

  test('the frozen planet has the same borders in pictures of its own', () => {
    const warm = [
      middle('rrr', 'aaa', 'aaa'),
      middle('rrr', 'lll', 'lll'),
      middle('lll', 'aaa', 'aaa'),
    ];
    const cold = [
      middle('iii', 'sss', 'sss'),
      middle('iii', 'ccc', 'ccc'),
      middle('ccc', 'sss', 'sss'),
    ];
    const apart = cold.map((index, i) => index - (warm[i] ?? 0));
    expect(apart[0]).toBeGreaterThanOrEqual(3 * 46);
    expect(new Set(apart).size).toBe(1);
    expect(middle('sss', 'sss', 'sss')).toBe(-1);
  });

  test('ground repeats, and every number is on its sheet', () => {
    const { ground, borders } = groundLayers(generateWorld(4, 'home', 'round'), 'green');
    const kinds = new Set(ground.flat().map((tile) => (tile < 0 ? -1 : Math.floor(tile / 64))));
    expect([...kinds].sort()).toEqual([-1, 0, 1, 2]);
    // Eight tiles on, the same place in the pattern comes back, on whatever kind of ground.
    expect((ground[128]?.[128] ?? 0) % 64).toBe((ground[136]?.[120] ?? 1) % 64);
    expect(Math.max(...borders.map((row) => Math.max(...row)))).toBeLessThanOrEqual(3 * 46);
  });

  test('a corner counts only if neither side beside it does', () => {
    expect(middle('aar', 'aaa', 'aaa')).toBe(1 + BLOBS.indexOf(16));
    expect(middle('rrr', 'aaa', 'aaa')).toBe(middle('ara', 'aaa', 'aaa'));
  });
});

describe('corrupted ground', () => {
  test('covers its tiles, and frays on those around them', () => {
    const tiles = corruptionTiles([{ x: 5, y: 6 }], gridOf('square'));
    expect(tiles.size).toBe(9);
    expect(tiles.get('5,6')).toBe(6 * 8 + 5);
    // The tile to the north borders on it in the south.
    expect(tiles.get('5,5')).toBe(64 + BLOBS.indexOf(1 << 2));
    // The one to the north-west, only at its south-east corner.
    expect(tiles.get('4,5')).toBe(64 + BLOBS.indexOf(32));
  });

  test('is whole inside, and nothing where there is none', () => {
    const square = Array.from({ length: 9 }, (_, i) => ({ x: i % 3, y: Math.floor(i / 3) }));
    const tiles = corruptionTiles(square, gridOf('square'));
    expect(square.every(({ x, y }) => (tiles.get(`${x},${y}`) ?? 99) < 64)).toBe(true);
    expect(corruptionTiles([], gridOf('square')).size).toBe(0);
  });
});

test('there is a picture for everything the game asks for', () => {
  const { textures } = JSON.parse(readFileSync('public/assets/sprites.json', 'utf8')) as {
    textures: { frames: { filename: string }[] }[];
  };
  const names = textures.flatMap(({ frames }) => frames.map(({ filename }) => filename));
  const upTo = (count: number) => Array.from({ length: count }, (_, i) => i);
  const wanted = [
    ...ITEM_IDS.map((item) => `item-${item}`),
    ...TECHNOLOGY_IDS.map((id) => `technology-${id}`),
    ...Object.entries({
      extractor: 12,
      furnace: 6,
      assembler: 16,
      arc_furnace: 6,
      deep_extractor: 12,
      generator: 6,
      infernal_generator: 6,
      maw: 12,
      demon_forge: 8,
      ward: 8,
      heater: 6,
      gate: 8,
      research_lab: 8,
    }).flatMap(([type, frames]) => [`${type}-still`, ...upTo(frames).map((i) => `${type}-${i}`)]),
    ...[1, 2, 3, 4, 5, 6, 7].flatMap((shape) =>
      upTo(4).flatMap((rotation) => upTo(16).map((i) => `belt-${shape}-${rotation}-${i}`)),
    ),
    ...upTo(4).flatMap((i) => [`splitter-${i}`, `port-in-${i}`, `port-out-${i}`]),
    ...upTo(5).map((i) => `storage-${i}`),
    ...upTo(ENGINE_STAGES.length + 1).flatMap((i) => [`engine-${i}`, `engine-${i}-awake`]),
    'soul_forge-still',
    ...upTo(4).map((i) => `port-fuel-${i}`),
    ...['normal', 'infernal'].flatMap((kind) => upTo(8).map((i) => `soul_forge-${kind}-${i}`)),
    ...upTo(3).map((i) => `smoke-${i}`),
    ...[
      'junction',
      'power_pole',
      'infernal_pole',
      'core',
      'glow',
      'spark',
      'no-power',
      'starving',
      'cold',
    ],
    ...['barge_pad', 'barge', 'barge-shadow', 'dead_engine'],
    ...Object.keys(RAISED).flatMap((type) => [`height-${type}`, `shadow-${type}`]),
  ];
  // A shadow is drawn in parts, as many as its building leaves to be seen.
  const isPart = (name: string) => /^shadow-.*-\d$/.test(name);
  expect(names.filter(isPart).length).toBeGreaterThanOrEqual(Object.keys(RAISED).length);
  expect(names.filter((name) => !isPart(name)).toSorted()).toEqual(wanted.toSorted());
});

test('old corruption covers the same tiles as in a game that begins there', () => {
  const grid = gridOf('belt');
  const { scars } = makePlanet(7, 'scarred');
  // One more across the meeting line, and one that reaches beyond the southern edge.
  const all = [...scars, { x: 1, y: 100, tiles: 7 }, { x: 301, y: 244, tiles: 5 }];
  const inGame = new Ground(oldCorruption(all), grid);
  const expected: string[] = [];
  for (let y = 0; y < grid.height; y++)
    for (let x = 0; x < grid.width; x++) if (inGame.isCorrupted(x, y)) expected.push(`${x},${y}`);
  const tiles = scarredTiles(all, grid).map(({ x, y }) => `${x},${y}`);
  expect(tiles.toSorted()).toEqual(expected.toSorted());
  expect(scars.length).toBeGreaterThan(0);
});

test('what lies under a building is the same as its tiles one by one, also across the meeting line', () => {
  const grid = gridOf('belt');
  const ground = new Ground(
    [
      { x: 1, y: 100, reach: 5 * PARTS_PER_TILE },
      { x: 13, y: 104, reach: 4 * PARTS_PER_TILE },
      { x: 760, y: 95, reach: 3.5 * PARTS_PER_TILE },
    ],
    grid,
  );
  const found = new Set<string>();
  for (const type of ['ward', 'furnace', 'maw', 'demon_forge'] as const) {
    const { size } = BUILDINGS[type];
    for (let east = -14; east < 18; east++)
      for (let y = 38; y < 62; y++) {
        const x = grid.column(east);
        const tiles = Array.from({ length: size * size }, (_, i) =>
          ground.isCorrupted(grid.column(x + (i % size)), y + Math.floor(i / size)),
        );
        const expected = tiles.every(Boolean) ? 'all' : tiles.some(Boolean) ? 'part' : 'none';
        expect(ground.under({ type, x, y, rotation: 0 }), `${type} at ${x}, ${y}`).toBe(expected);
        found.add(expected);
      }
  }
  expect(found.size).toBe(3);
});
