import { describe, expect, test } from 'vitest';
import { groundLayers } from '../../src/game/ground';
import { addEdge, edgeRadius, stars } from '../../src/game/planetEdge';
import { ShapeList, type Point } from '../../src/game/render/shapes';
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

  test('is closed all around, with every star', () => {
    const triangles: Point[][] = [];
    const rects: number[][] = [];
    const shapes = {
      triangle: (a: Point, b: Point, c: Point) => triangles.push([a, b, c]),
      rect: (x: number, y: number, size: number) => rects.push([x, y, size]),
    };
    addEdge(shapes, round, 'rime');
    expect(rects).toEqual(stars(round).map(({ x, y, size }) => [x, y, size]));
    // The cover over the outer tiles leaves no gap that they could show through.
    const edge = edgeRadius(round) ?? 0;
    const out = ({ x, y }: Point) => Math.hypot(x - MIDDLE, y - MIDDLE);
    const area = ([a, b, c]: Point[]) =>
      a && b && c ? Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2 : 0;
    const cover = triangles.filter((corners) =>
      corners.every(
        (corner) =>
          Math.min(Math.abs(out(corner) - edge), Math.abs(out(corner) - edge - 3 * TILE_SIZE)) < 1,
      ),
    );
    const sum = cover.reduce((all, corners) => all + area(corners), 0);
    const ring = 90 * Math.sin(Math.PI / 90) * ((edge + 3 * TILE_SIZE) ** 2 - edge ** 2);
    expect(sum / ring).toBeCloseTo(1);
  });

  test('a square map has none', () => {
    const square = generateWorld(1);
    expect(edgeRadius(square)).toBeNull();
    expect(stars(square)).toEqual([]);
    const shapes = new ShapeList();
    addEdge(shapes, square, 'cinder');
    expect(shapes.count).toBe(0);
    expect(groundLayers(square, 'cinder').ground.flat()).not.toContain(-1);
  });
});
