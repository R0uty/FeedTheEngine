import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ENGINE_STAGES } from '../../src/data/engine';
import { BLOBS, groundLayers } from '../../src/game/ground';
import { ITEM_IDS } from '../../src/shared/items';
import { generateWorld, type Terrain, type WorldMap } from '../../src/world/generateWorld';

/** A map of 3 x 3 tiles from letters: a for ash, r for rock, l for lava. */
function tiny(...rows: string[]): WorldMap {
  const kinds: Record<string, Terrain> = { a: 'ash', r: 'rock', l: 'lava' };
  return {
    ...generateWorld(1),
    size: 3,
    terrainAt: (x, y) => kinds[rows[y]?.[x] ?? ''] ?? null,
    depositAt: () => null,
  };
}
const middle = (...rows: string[]) => groundLayers(tiny(...rows)).borders[1]?.[1] ?? -9;

describe('borders of the ground', () => {
  test('there are 46 ways to border on something', () => {
    expect(BLOBS).toHaveLength(46);
  });

  test('none inside a kind of ground, or at the edge of the map', () => {
    expect(middle('aaa', 'aaa', 'aaa')).toBe(-1);
    expect(middle('lll', 'lll', 'lll')).toBe(-1);
    expect(groundLayers(tiny('rrr', 'rrr', 'rrr')).borders.flat()).toEqual(Array(9).fill(-1));
  });

  test('rock leaves rubble on ash, and lava has a bank and lights what lies beside it', () => {
    const [north] = [BLOBS.indexOf(1)];
    expect(middle('aaa', 'rrr', 'rrr')).toBe(-1);
    expect(middle('rrr', 'aaa', 'aaa')).toBe(1 + north);
    expect(middle('rrr', 'lll', 'lll')).toBe(1 + 46 + north);
    expect(middle('lll', 'aaa', 'aaa')).toBe(1 + 92 + north);
  });

  test('a corner counts only if neither side beside it does', () => {
    expect(middle('aar', 'aaa', 'aaa')).toBe(1 + BLOBS.indexOf(16));
    expect(middle('rrr', 'aaa', 'aaa')).toBe(middle('ara', 'aaa', 'aaa'));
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
    ...Object.entries({
      extractor: 12,
      furnace: 6,
      assembler: 16,
      arc_furnace: 6,
      deep_extractor: 12,
      generator: 6,
      infernal_generator: 6,
    }).flatMap(([type, frames]) => [`${type}-still`, ...upTo(frames).map((i) => `${type}-${i}`)]),
    ...[1, 2, 3, 4, 5, 6, 7].flatMap((shape) =>
      upTo(4).flatMap((rotation) => upTo(16).map((i) => `belt-${shape}-${rotation}-${i}`)),
    ),
    ...upTo(4).flatMap((i) => [`splitter-${i}`, `port-in-${i}`, `port-out-${i}`]),
    ...upTo(5).map((i) => `storage-${i}`),
    ...upTo(ENGINE_STAGES.length + 1).flatMap((i) => [`engine-${i}`, `engine-${i}-awake`]),
    'soul_forge-still',
    ...['normal', 'infernal'].flatMap((kind) => upTo(8).map((i) => `soul_forge-${kind}-${i}`)),
    ...upTo(3).map((i) => `smoke-${i}`),
    ...['junction', 'power_pole', 'infernal_pole', 'core', 'glow', 'spark', 'no-power'],
  ];
  expect(names.toSorted()).toEqual(wanted.toSorted());
});
