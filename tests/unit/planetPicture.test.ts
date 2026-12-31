import { describe, expect, test } from 'vitest';
import { paintPlanet } from '../../src/game/planetPicture';
import { generateWorld } from '../../src/world/generateWorld';

const world = generateWorld(4, 'home', 'round');
const pixel = ({ colours, width }: ReturnType<typeof paintPlanet>, x: number, y: number) => [
  ...colours.slice((y * width + x) * 4, (y * width + x) * 4 + 4),
];

describe('the picture of a planet', () => {
  test('tells nothing about where ore lies', () => {
    const bare = paintPlanet({ grid: world.grid, terrainAt: world.terrainAt }, 'cinder');
    expect(paintPlanet(world, 'cinder').colours).toEqual(bare.colours);
  });

  test('is darker where nobody has been, but lava still glows there', () => {
    const [seen, unseen] = [
      paintPlanet(world, 'cinder'),
      paintPlanet(world, 'cinder', () => false),
    ];
    expect(pixel(unseen, 128, 128)[0]).toBeLessThan((pixel(seen, 128, 128)[0] ?? 0) / 2);
    const lava = Array.from({ length: 256 }, (_, x) => x).find(
      (x) => world.terrainAt(x, 60) === 'lava',
    );
    expect(pixel(unseen, lava ?? 0, 60)[3]).toBeGreaterThan(0);
    expect(pixel(paintPlanet(world, 'green'), lava ?? 0, 60)[3]).toBe(0);
  });
});
