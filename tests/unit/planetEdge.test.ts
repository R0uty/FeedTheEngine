import { describe, expect, test } from 'vitest';
import { groundLayers } from '../../src/game/ground';
import { edgeRadius, stars } from '../../src/game/planetEdge';
import { TILE_SIZE } from '../../src/shared/grid';
import { generateWorld } from '../../src/world/generateWorld';

const round = generateWorld(4, 'home', 'round');
const MIDDLE = 128 * TILE_SIZE;

describe('the edge of a round planet', () => {
  test('cuts through no tile that can be built on, and rock lies under all of it', () => {
    const { ground } = groundLayers(round, 'cinder');
    const edge = edgeRadius(round) ?? 0;
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 256; x++) {
        const corners = [0, 1].flatMap((dx) =>
          [0, 1].map((dy) => Math.hypot((x + dx - 128) * TILE_SIZE, (y + dy - 128) * TILE_SIZE)),
        );
        if (round.terrainAt(x, y)) expect(Math.max(...corners)).toBeLessThanOrEqual(edge);
        if (Math.min(...corners) < edge) expect(ground[y]?.[x]).toBeGreaterThanOrEqual(0);
      }
  });

  test('has nothing far beyond it but stars', () => {
    const { ground, borders, deposits } = groundLayers(round, 'cinder');
    expect([ground[0]?.[0], borders[0]?.[0], deposits[0]?.[0]]).toEqual([-1, -1, -1]);
    const sky = stars(round);
    expect(sky.length).toBeGreaterThan(200);
    for (const { x, y } of sky)
      expect(Math.hypot(x - MIDDLE, y - MIDDLE)).toBeGreaterThan(edgeRadius(round) ?? 0);
  });

  test('a square map has none', () => {
    const square = generateWorld(1);
    expect(edgeRadius(square)).toBeNull();
    expect(stars(square)).toEqual([]);
    expect(groundLayers(square, 'cinder').ground.flat()).not.toContain(-1);
  });
});
