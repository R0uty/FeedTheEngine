import type { Terrain, WorldMap } from '../world/generateWorld';

/** The colours of a planet from far away. Ore is left out: finding it is part of the game. */
const COLOURS: Readonly<Record<Terrain, readonly [number, number, number]>> = {
  ash: [58, 53, 56],
  rock: [102, 92, 92],
  lava: [255, 112, 32],
  snow: [112, 121, 136],
  ice: [74, 94, 124],
  chasm: [14, 18, 34],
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
  readonly size: number;
  /** Red, green, blue, and how much the ground glows by itself. */
  readonly colours: Uint8Array;
  readonly heights: Uint8Array;
}

/** One pixel for each tile. */
export function paintPlanet(
  { size, terrainAt }: Pick<WorldMap, 'size' | 'terrainAt'>,
  isSeen: (x: number, y: number) => boolean = () => true,
): PlanetPicture {
  const colours = new Uint8Array(size * size * 4);
  const heights = new Uint8Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const terrain = terrainAt(x, y);
      if (!terrain) continue;
      const i = y * size + x;
      const light = isSeen(x, y) ? 1 : UNSEEN;
      COLOURS[terrain].forEach((value, channel) => (colours[i * 4 + channel] = value * light));
      colours[i * 4 + 3] = terrain === 'lava' ? 255 * light : 0;
      heights[i] = HEIGHTS[terrain];
    }
  return { size, colours, heights };
}

/** For square maps, which are no globes. */
export function drawFlat({ size, colours }: PlanetPicture, canvas: HTMLCanvasElement): void {
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return;
  const picture = context.createImageData(size, size);
  picture.data.set(colours.map((value, i) => (i % 4 === 3 ? 255 : value)));
  context.putImageData(picture, 0, 0);
}
