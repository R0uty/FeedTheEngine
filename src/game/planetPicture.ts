import type { Terrain, WorldMap } from '../world/generateWorld';
import { RANK } from './ground';
import { GLOWS, type Scenery } from './scenery';

type Colour = readonly [number, number, number];
/**
 * The colours of a planet from far away: low ground, high ground, and what nothing stands on. Ore is
 * left out: finding it is part of the game.
 */
const COLOURS: Readonly<Record<Scenery, readonly [Colour, Colour, Colour]>> = {
  cinder: [
    [58, 53, 56],
    [102, 92, 92],
    [255, 112, 32],
  ],
  green: [
    [52, 66, 36],
    [98, 101, 84],
    [18, 52, 56],
  ],
  rime: [
    [112, 121, 136],
    [74, 94, 124],
    [14, 18, 34],
  ],
};
/** For the light on slopes, from 0 to 255. */
const HEIGHTS: Readonly<Record<Terrain, number>> = {
  ash: 110,
  rock: 220,
  lava: 40,
  snow: 150,
  ice: 90,
  chasm: 0,
};
/** How much is left of the colour of ground that was never in sight. */
const UNSEEN = 0.3;

export interface PlanetPicture {
  readonly width: number;
  readonly height: number;
  /** Red, green, blue, and how much the ground glows by itself. */
  readonly colours: Uint8Array;
  readonly heights: Uint8Array;
}

/** One pixel for each tile. */
export function paintPlanet(
  { grid, terrainAt }: Pick<WorldMap, 'grid' | 'terrainAt'>,
  scenery: Scenery,
  isSeen: (x: number, y: number) => boolean = () => true,
): PlanetPicture {
  const { width, height } = grid;
  const colours = new Uint8Array(width * height * 4);
  const heights = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const terrain = terrainAt(x, y);
      if (!terrain) continue;
      const i = y * width + x;
      const light = isSeen(x, y) ? 1 : UNSEEN;
      COLOURS[scenery][RANK[terrain]].forEach(
        (value, channel) => (colours[i * 4 + channel] = value * light),
      );
      colours[i * 4 + 3] = terrain === 'lava' && GLOWS[scenery] ? 255 * light : 0;
      heights[i] = HEIGHTS[terrain];
    }
  return { width, height, colours, heights };
}
