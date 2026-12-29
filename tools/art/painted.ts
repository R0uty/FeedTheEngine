// Turns painted pictures into the files of the game: `npm run art:painted <folder of the pack>`.
// Needs ImageMagick. The originals are large and are not part of the repository.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PAINTED_PATTERN } from '../../src/game/ground.ts';
import { TILE_SIZE } from '../../src/shared/grid.ts';
import { paintedGroundSheet } from './ground.ts';
import {
  heightOf,
  PAINTINGS,
  SOURCES,
  sourceFile,
  UNITS,
  type Painting,
} from './paintedSprites.ts';
import { toPng } from './png.ts';

const OUT = 'public/assets';

/** Where each picture is in a pack, what the game calls it, and what happens to it on the way. */
const PICTURES: readonly { from: string; to: string; change: readonly string[] }[] = [
  { from: 'menu/background.png', to: 'menu.webp', change: ['-quality', '86'] },
  {
    from: 'interface/panel.png',
    to: 'panel.webp',
    // Without the empty border, and so small that a corner is 40 pixels wide: see `panel` in
    // src/app/styles.css.
    change: ['-crop', '974x971+25+26', '+repage', '-resize', '512x512!', '-quality', '92'],
  },
];

/**
 * Ground of planets: the folder in a pack, and how much lighter each of its pictures becomes. Water as
 * dark as it was painted could not be told from ground that was never in sight.
 */
const GROUNDS = [
  { from: 'planets/green', to: 'ground-green.webp', light: { open: 1, rough: 1, impassable: 1.7 } },
] as const;

const [pack] = process.argv.slice(2);
if (!pack) throw new Error('Which folder? npm run art:painted <folder of the pack>');
for (const { from, to, change } of PICTURES) {
  const source = join(pack, from);
  if (!existsSync(source)) {
    console.log(`${from} is not in this pack, so ${to} stays as it is`);
    continue;
  }
  const target = join(OUT, to);
  execFileSync('magick', [source, '-strip', ...change, '-define', 'webp:method=6', target]);
  console.log(`${target}: ${Math.round(statSync(target).size / 1024)} KB`);
}

const side = PAINTED_PATTERN * TILE_SIZE;
for (const { from, to, light } of GROUNDS) {
  const sources = Object.entries(light).map(([name, factor]) => ({
    file: join(pack, from, `${name}.png`),
    factor,
  }));
  if (!sources.every(({ file }) => existsSync(file))) {
    console.log(`${from} is not whole in this pack, so ${to} stays as it is`);
    continue;
  }
  const pictures = sources.map(({ file, factor }) => {
    const change = ['-resize', `${side}x${side}!`, '-evaluate', 'multiply', `${factor}`];
    const raw = execFileSync('magick', [file, ...change, '-depth', '8', 'rgba:-'], {
      maxBuffer: side * side * 4 + 1,
    });
    return { width: side, height: side, pixels: new Uint8ClampedArray(raw) };
  });
  const { width, height, pixels } = paintedGroundSheet(pictures);
  const target = join(OUT, to);
  execFileSync(
    'magick',
    ['-size', `${width}x${height}`, '-depth', '8', 'rgba:-', '-alpha', 'off'].concat([
      '-quality',
      '94',
      '-define',
      'webp:method=6',
      target,
    ]),
    { input: pixels },
  );
  console.log(`${target}: ${Math.round(statSync(target).size / 1024)} KB`);
}

// Buildings, cut to what is painted and made as small as their frames need. `npm run art` goes on
// from there, so it does not need the pack.
let buildings = 0;
for (const [name, painting] of Object.entries<Painting>(PAINTINGS)) {
  const states = Object.entries(painting.files);
  if (!states.every(([, file]) => existsSync(join(pack, file)))) {
    console.log(`${name} is not whole in this pack, so it stays as it is`);
    continue;
  }
  mkdirSync(SOURCES, { recursive: true });
  const [x, y, w, h] = painting.bounds;
  const width = painting.width * painting.detail;
  const height = heightOf(painting) * painting.detail;
  for (const [state, file] of states) {
    const change = ['-resize', `${UNITS}x${UNITS}`, '-background', 'none', '-extent'];
    const offset = [x, y].map((value) => (value < 0 ? `${value}` : `+${value}`)).join('');
    const raw = execFileSync(
      'magick',
      [join(pack, file), ...change, `${w}x${h}${offset}`, '-resize', `${width}x${height}!`].concat([
        '-depth',
        '8',
        'rgba:-',
      ]),
      { maxBuffer: width * height * 4 + 1 },
    );
    const pixels = new Uint8ClampedArray(raw);
    writeFileSync(sourceFile(name, state), toPng({ width, height, pixels }));
  }
  buildings++;
}
if (buildings) console.log(`${buildings} buildings are in ${SOURCES}. Now run: npm run art`);
