// Draws everything the game shows into public/assets: `npm run art`. With names, as in
// `npm run art furnace core`, only those are drawn anew and the rest comes from the last run.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import {
  bordersSheet,
  corruptionSheet,
  depositsSheet,
  greenBordersSheet,
  groundSheet,
} from './ground.ts';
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

  writeFileSync(`${OUT}/ground.png`, toPng(groundSheet()));
  writeFileSync(`${OUT}/borders.png`, toPng(bordersSheet()));
  writeFileSync(`${OUT}/borders-green.png`, toPng(greenBordersSheet()));
  writeFileSync(`${OUT}/deposits.png`, toPng(depositsSheet()));
  writeFileSync(`${OUT}/corruption.png`, toPng(corruptionSheet()));
  pack(sprites.map(({ name }) => ({ name, picture: fromCache(readFileSync(file(name))) })));
}

/** Puts all pictures on as few sheets as possible, in rows of similar height. */
function pack(pictures: { name: string; picture: Picture }[]): void {
  pictures.sort((a, b) => b.picture.height - a.picture.height || (a.name < b.name ? -1 : 1));
  const sheets: { picture: Picture; frames: Frame[] }[] = [];
  let [x, y, row] = [SHEET, SHEET, 0];
  for (const { name, picture } of pictures) {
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
    x += w + GAP;
    row = Math.max(row, h);
  }
  const textures = sheets.map(({ picture, frames }, i) => {
    writeFileSync(`${OUT}/sprites-${i}.png`, toPng(picture));
    return {
      image: `sprites-${i}.png`,
      format: 'RGBA8888',
      size: { w: SHEET, h: SHEET },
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
  // Sheets of an earlier run that needed more of them.
  for (let i = sheets.length; existsSync(`${OUT}/sprites-${i}.png`); i++)
    rmSync(`${OUT}/sprites-${i}.png`);
  writeFileSync(`${OUT}/sprites.json`, JSON.stringify({ textures }) + '\n');
  console.log(`${pictures.length} pictures on ${sheets.length} sheets`);
}
