import { readFileSync } from 'node:fs';
import { Relief } from '../../src/game/relief';
import { readAtlas, type Frame } from '../../src/game/render/atlas';
import { RELIEF_IMAGE } from '../../src/game/render/reliefSheet';
import { fromCache } from '../../tools/art/png';

const assets = 'public/assets';
export const { frames: FRAMES } = readAtlas(
  JSON.parse(readFileSync(`${assets}/sprites.json`, 'utf8')),
);
const { width, pixels } = fromCache(readFileSync(`${assets}/${RELIEF_IMAGE}`));
/** The heights that the game has. */
export const RELIEF = new Relief(FRAMES, { width, data: pixels });
/** Of a pixel of the picture of a shadow, counted in rows. From 0 to 255. */
export const darknessAt = (frame: Frame, i: number) =>
  pixels[((frame.y + Math.floor(i / frame.w)) * width + frame.x + (i % frame.w)) * 4 + 3] ?? 0;
