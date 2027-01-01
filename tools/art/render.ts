// Draws everything the game shows into public/assets: `npm run art`. With names, as in
// `npm run art furnace core`, only those are drawn anew and the rest comes from the last run.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { RELIEF_IMAGE } from '../../src/game/render/reliefSheet.ts';
import { bordersSheet, corruptionSheet, depositsSheet, greenBordersSheet } from './ground.ts';
import { reliefPictures, type Part } from './heights.ts';
import { fromCache, toPng } from './png.ts';
import { render, type Picture } from './solid.ts';
import { allSprites } from './sprites.ts';

const OUT = 'public/assets';
/** Pictures of the last run. */
const CACHE = 'node_modules/.cache/art';
const SHEET = 2048;
/** Smaller sizes of a sheet mix neighbouring pixels, so sprites keep their distance. */
const GAP = 8;

const file = (name: string) => `${CACHE}/${name}.png`;

interface Frame {
  filename: string;
  frame: { x: number; y: number; w: number; h: number };
}

if (isMainThread) await main();
else work();

function work(): void {
  const sprites = new Map(allSprites().map((sprite) => [sprite.name, sprite]));
  parentPort?.on('message', (name: string) => {
    const sprite = sprites.get(name);
    if (!sprite) throw new Error(`No sprite ${name}`);
    const { scene, size, above, draw } = sprite;
    writeFileSync(file(name), toPng(draw ? draw() : render(scene, size, size, above)));
    parentPort?.postMessage(name);
  });
}

async function main(): Promise<void> {
  mkdirSync(CACHE, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const wanted = process.argv.slice(2);
  const sprites = allSprites();
  // The large ones first, so that none is left for last.
  const queue = sprites
    .filter(
      ({ name }) =>
        !existsSync(file(name)) ||
        wanted.length === 0 ||
        wanted.some((start) => name === start || name.startsWith(`${start}-`)),
    )
    .sort((a, b) => b.size * b.scene.parts.length - a.size * a.scene.parts.length)
    .map(({ name }) => name);
  console.log(`Drawing ${queue.length} of ${sprites.length} pictures`);
  const crew = Math.min(Math.max(availableParallelism() - 1, 1), queue.length);
  await Promise.all(
    Array.from(
      { length: crew },
      () =>
        new Promise<void>((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url));
          const next = () => {
            const name = queue.shift();
            if (name) worker.postMessage(name);
            else void worker.terminate().then(() => resolve());
          };
          worker.on('message', next);
          worker.on('error', reject);
          next();
        }),
    ),
  );

  writeFileSync(`${OUT}/borders.png`, toPng(bordersSheet()));
  writeFileSync(`${OUT}/borders-green.png`, toPng(greenBordersSheet()));
  writeFileSync(`${OUT}/deposits.png`, toPng(depositsSheet()));
  writeFileSync(`${OUT}/corruption.png`, toPng(corruptionSheet()));
  pack(sprites.map(({ name }) => ({ name, picture: fromCache(readFileSync(file(name))) })));
}

interface Named {
  name: string;
  picture: Picture;
  /** Pieces of it that are drawn on their own. */
  parts?: readonly Part[];
}

/** Puts all pictures on sheets, and the heights and shadows of buildings on one of their own. */
function pack(pictures: Named[]): void {
  const relief = reliefPictures(pictures);
  const textures = [
    ...arrange(pictures, (i) => `sprites-${i}.png`),
    ...arrange(
      relief,
      (i) => {
        if (i > 0) throw new Error('The heights need more than one sheet.');
        return RELIEF_IMAGE;
      },
      true,
    ),
  ];
  // Sheets of an earlier run that needed more of them.
  for (let i = textures.length - 1; existsSync(`${OUT}/sprites-${i}.png`); i++)
    rmSync(`${OUT}/sprites-${i}.png`);
  writeFileSync(`${OUT}/sprites.json`, JSON.stringify({ textures }) + '\n');
  console.log(`${pictures.length} pictures on ${textures.length - 1} sheets`);
}

/** Writes them on as few sheets as possible, in rows of similar height. `isShort` cuts off empty rows. */
function arrange(pictures: Named[], nameOf: (sheet: number) => string, isShort = false) {
  pictures.sort((a, b) => b.picture.height - a.picture.height || (a.name < b.name ? -1 : 1));
  const sheets: { picture: Picture; frames: Frame[] }[] = [];
  let [x, y, row] = [SHEET, SHEET, 0];
  for (const { name, picture, parts = [] } of pictures) {
    const [w, h] = [picture.width, picture.height];
    if (x + w + GAP > SHEET) [x, y, row] = [GAP, y + row + GAP, 0];
    if (y + h + GAP > SHEET || sheets.length === 0) {
      const pixels = new Uint8ClampedArray(SHEET * SHEET * 4);
      sheets.push({ picture: { width: SHEET, height: SHEET, pixels }, frames: [] });
      [x, y, row] = [GAP, GAP, 0];
    }
    const sheet = sheets.at(-1);
    if (!sheet) continue;
    // Edges reach into the gap, or lines would show between neighbouring conveyors.
    const spill = name.startsWith('belt-') ? GAP / 2 : 0;
    for (let v = -spill; v < h + spill; v++) {
      for (let u = -spill; u < w + spill; u++) {
        const [px, py] = [Math.min(Math.max(u, 0), w - 1), Math.min(Math.max(v, 0), h - 1)];
        const from = (py * w + px) * 4;
        const pixel = picture.pixels.subarray(from, from + 4);
        sheet.picture.pixels.set(pixel, ((y + v) * SHEET + x + u) * 4);
      }
    }
    sheet.frames.push({ filename: name, frame: { x, y, w, h } });
    for (const part of parts)
      sheet.frames.push({
        filename: part.name,
        frame: { x: x + part.x, y: y + part.y, w: part.w, h: part.h },
      });
    x += w + GAP;
    row = Math.max(row, h);
  }
  return sheets.map(({ picture, frames }, i) => {
    if (isShort) {
      picture.height = Math.max(...frames.map(({ frame }) => frame.y + frame.h)) + GAP;
      picture.pixels = picture.pixels.slice(0, SHEET * picture.height * 4);
    }
    writeFileSync(`${OUT}/${nameOf(i)}`, toPng(picture));
    return {
      image: nameOf(i),
      format: 'RGBA8888',
      size: { w: SHEET, h: picture.height },
      scale: 1,
      frames: frames.map((entry) => ({
        ...entry,
        rotated: false,
        trimmed: false,
        sourceSize: { w: entry.frame.w, h: entry.frame.h },
        spriteSourceSize: { x: 0, y: 0, w: entry.frame.w, h: entry.frame.h },
      })),
    };
  });
}
