import type { Character, Ground } from '../shared/planet';
import { generateWorld, type Terrain } from '../world/generateWorld';
import { hashUnit } from '../world/noise';

/** The planet from far away. Ore is left out: finding it is part of the game. */
const COLOURS: Readonly<Record<Terrain, readonly [number, number, number]>> = {
  ash: [47, 44, 48],
  rock: [78, 71, 74],
  lava: [236, 104, 30],
  snow: [168, 180, 198],
  ice: [128, 152, 184],
  chasm: [14, 18, 34],
};

/** Paints one pixel for each tile. The canvas gets the size of the planet. */
export function surveyPlanet(ground: Ground, canvas: HTMLCanvasElement): Character {
  const world = generateWorld(ground.seed, 'home', ground.map);
  const { radius, character } = world;
  // The space around a round one is left out.
  const [size, from] = [radius * 2, world.size / 2 - radius];
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return character;
  const picture = context.createImageData(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const terrain = world.terrainAt(from + x, from + y);
      if (!terrain) continue;
      // Lit from the north-west, like everything else, and darker towards the edge.
      const [dx, dy] = [x / size - 0.5, y / size - 0.5];
      const light =
        terrain === 'lava' ? 1 : Math.max(1 - (dx + dy) * 0.9 - (dx ** 2 + dy ** 2), 0.2);
      const grain = 0.9 + 0.2 * hashUnit(5, x, y);
      const colour = COLOURS[terrain].map((v) => v * light * grain);
      picture.data.set([...colour, 255], (y * size + x) * 4);
    }
  context.putImageData(picture, 0, 0);
  return character;
}
