// Turns painted pictures into the files of the game: `npm run art:painted <folder of the pack>`.
// Needs ImageMagick. The originals are large and are not part of the repository.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEPOSIT_RESOURCES } from '../../src/data/resources.ts';
import { GROUND_PATTERN } from '../../src/game/ground.ts';
import { TILE_SIZE } from '../../src/shared/grid.ts';
import { ITEM_IDS } from '../../src/shared/items.ts';
import { paintedGroundSheet } from './ground.ts';
import {
  heightOf,
  PAINTINGS,
  SOURCES,
  sourceFile,
  UNITS,
  type Painting,
} from './paintedSprites.ts';
import {
  CLUSTER,
  CORRUPTION_FILE,
  depositFile,
  ITEM_DETAIL,
  ITEM_HEIGHT,
  ITEM_WIDTH,
  itemFile,
} from './paintedItems.ts';
import { toPng } from './png.ts';
import type { Picture } from './solid.ts';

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

const lighter = (factor: number) => ['-evaluate', 'multiply', `${factor}`];
/**
 * Ground of planets: the folder in a pack, and what happens to its pictures. They are as light as the
 * light of the game and the borders between them need: water or a chasm as dark as painted could not
 * be told from ground that was never in sight, and snow must not outshine the fires.
 */
const GROUNDS: readonly { from: string; to: string; change: Record<string, string[]> }[] = [
  {
    from: 'planets/ash',
    to: 'ground-cinder.webp',
    change: {
      open: ['-modulate', '100,55', ...lighter(1.22)],
      rough: lighter(1.5),
      impassable: lighter(1.6),
    },
  },
  {
    from: 'planets/green',
    to: 'ground-green.webp',
    change: { open: lighter(1), rough: lighter(1), impassable: lighter(1.7) },
  },
  {
    from: 'planets/rime',
    to: 'ground-rime.webp',
    change: {
      open: lighter(0.65),
      rough: lighter(0.92),
      // Also takes the contrast from its ledges, which would show that the pattern repeats.
      impassable: ['-fill', '#141a24', '-colorize', '45'],
    },
  },
];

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

/** A picture as the changes leave it, which has to be `width` x `height`. */
function read(file: string, width: number, height: number, change: readonly string[]): Picture {
  const raw = execFileSync('magick', [file, ...change, '-depth', '8', 'rgba:-'], {
    maxBuffer: width * height * 4 + 1,
  });
  return { width, height, pixels: new Uint8ClampedArray(raw) };
}

const side = GROUND_PATTERN * TILE_SIZE;
for (const { from, to, change } of GROUNDS) {
  const sources = Object.entries(change).map(([name, change]) => ({
    file: join(pack, from, `${name}.png`),
    change,
  }));
  if (!sources.every(({ file }) => existsSync(file))) {
    console.log(`${from} is not whole in this pack, so ${to} stays as it is`);
    continue;
  }
  const pictures = sources.map(({ file, change }) =>
    read(file, side, side, ['-resize', `${side}x${side}!`, ...change]),
  );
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

// Items, ore and corruption, small. `npm run art` goes on from there as well.
const [itemWidth, itemHeight] = [ITEM_WIDTH * ITEM_DETAIL, ITEM_HEIGHT * ITEM_DETAIL];
const fitted = (width: number, height: number) =>
  ['-trim', '+repage', '-resize', `${width}x${height}`, '-background', 'none'].concat([
    '-gravity',
    'center',
    '-extent',
    `${width}x${height}`,
  ]);
const SMALL = [
  ...ITEM_IDS.map((item) => ({
    from: `items/${item}.png`,
    to: itemFile(item),
    size: [itemWidth, itemHeight],
    change: [
      ...fitted(itemWidth, itemHeight),
      // Its light has the pale green of Soul Essence, not a colour of its own.
      ...(item === 'refined_essence' ? ['-modulate', '118,45,112'] : []),
    ],
  })),
  ...DEPOSIT_RESOURCES.map((resource) => ({
    from: `deposits/${resource}.png`,
    to: depositFile(resource),
    size: [CLUSTER, CLUSTER],
    change: fitted(CLUSTER, CLUSTER),
  })),
  {
    from: 'corruption.png',
    to: CORRUPTION_FILE,
    size: [side, side],
    change: ['-resize', `${side}x${side}!`],
  },
].filter(({ from }) => existsSync(join(pack, from)));
mkdirSync(SOURCES, { recursive: true });
for (const { from, to, size, change } of SMALL)
  writeFileSync(to, toPng(read(join(pack, from), size[0] ?? 0, size[1] ?? 0, change)));

// Buildings, cut to what is painted and made as small as their frames need. `npm run art` goes on
// from there, so it does not need the pack.
let buildings = 0;
for (const [name, painting] of Object.entries<Painting>(PAINTINGS)) {
  const states = Object.entries(painting.files);
  if (!states.every(([, file]) => existsSync(join(pack, file)))) {
    console.log(`${name} is not whole in this pack, so it stays as it is`);
    continue;
  }
  const [x, y, w, h] = painting.bounds;
  const width = painting.width * painting.detail;
  const height = heightOf(painting) * painting.detail;
  for (const [state, file] of states) {
    const change = ['-resize', `${UNITS}x${UNITS}`, '-background', 'none', '-extent'];
    const offset = [x, y].map((value) => (value < 0 ? `${value}` : `+${value}`)).join('');
    const picture = read(join(pack, file), width, height, [
      ...change,
      `${w}x${h}${offset}`,
      '-resize',
      `${width}x${height}!`,
    ]);
    writeFileSync(sourceFile(name, state), toPng(picture));
  }
  buildings++;
}
if (buildings + SMALL.length)
  console.log(
    `${buildings} buildings and ${SMALL.length} smaller pictures are in ${SOURCES}. Now run: npm run art`,
  );
