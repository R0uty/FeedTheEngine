import { existsSync } from 'node:fs';
import { look, sourceFile, type Colour } from './paintedSprites.ts';
import {
  bar,
  box,
  render,
  turned,
  without,
  type Material,
  type Part,
  type Picture,
} from './solid.ts';

// Conveyors in the metal of the painted machines. The pack has no bends or merges, so its tread and a
// riveted rail are laid along the ways of the items here. Splitters and junctions are solid shapes
// with painted grain, because painted ones cannot be read at the size of a tile.

/** Whether all pictures that these are made from are there. */
export const hasPaintedBelts = () =>
  ['tread', 'storage', 'barge_pad'].every((name) => existsSync(sourceFile(name, 'base')));

const T = 64;
const MIDDLE = T / 2;
/** Rails: how far their middle is from the edge of the tile, and half their width. */
const RAIL = 6;
const HALF = 3;
/** The chevrons repeat after this many pixels, and every second one is brighter. */
const CHEVRON = 16;

const wrap = (value: number, period: number) => ((value % period) + period) % period;
const scaled = (colour: Colour, by: number): Colour => [
  colour[0] * by,
  colour[1] * by,
  colour[2] * by,
  colour[3],
];

/** The painted tread, `along` the way of the items and `off` its middle, in pixels. */
function tread(along: number, off: number): Colour {
  const metal = look('tread', 'base');
  const side = Math.min(Math.max(off, -23), 23) * 2.45;
  const at = wrap(along, CHEVRON) / CHEVRON;
  // One chevron between two of the spikes, whose end fades into its start.
  const spot = (share: number) => metal(152.5 + share * 40.2, 521.7 + side);
  const [a, b] = [spot(at), spot(at + 1)];
  const fade = Math.max(1 - at / 0.2, 0) * 0.8;
  const plain = [0, 1, 2].map((c) => (a[c] ?? 0) * (1 - fade) + (b[c] ?? 0) * fade);
  // The edge of the bright ones. It starts at the tip in the middle and runs back to both sides.
  const edge = wrap(along + Math.abs(off) - 14.5, CHEVRON * 2);
  const shine = Math.abs(off) < 17 && edge < 3.5 ? 0.42 : 0;
  const near = 1 - Math.max(Math.abs(off) - 17, 0) * 0.07;
  const [red = 0, green = 0, blue = 0] = plain.map((value, c) => {
    const lit = value * 1.22;
    return (lit + ((([196, 156, 112] as const)[c] ?? 0) - lit) * shine) * near;
  });
  return [red, green, blue, 255];
}

/** The painted rail, from -1 to 1 `across`. */
function rail(along: number, across: number): Colour {
  const bronze = look('storage', 'base');
  const at = wrap(along, CHEVRON) - CHEVRON / 2;
  return scaled(bronze(277 + at * 5.86, 175.5 + across * 15.5), 0.58);
}

/** The rail at a place on a conveyor that leads east, if there is one. */
function railAt(shape: number, x: number, y: number): { along: number; across: number } | null {
  const [rear, left, right] = [shape & 1, shape & 2, shape & 4].map(Boolean);
  const inEnds = x < RAIL + HALF || x > T - RAIL - HALF;
  for (const [line, open] of [
    [RAIL, left],
    [T - RAIL, right],
  ] as const) {
    if (Math.abs(y - line) < HALF && (!open || inEnds))
      if (rear || x > RAIL - HALF) return { along: x, across: (y - line) / HALF };
    // Where a way comes in from this side, its own rails lead up to the corners.
    const beyond = line === RAIL ? y < RAIL : y > line;
    if (open && beyond)
      for (const post of [RAIL, T - RAIL])
        if (Math.abs(x - post) < HALF) return { along: y, across: (x - post) / HALF };
  }
  if (!rear && Math.abs(x - RAIL) < HALF && y > RAIL - HALF && y < T - RAIL + HALF)
    return { along: y, across: (x - RAIL) / HALF };
  return null;
}

function onGround(shape: number, x: number, y: number): boolean {
  const [rear, left, right] = [shape & 1, shape & 2, shape & 4].map(Boolean);
  if (y < RAIL) return !!left && x > RAIL && x < T - RAIL;
  if (y > T - RAIL) return !!right && x > RAIL && x < T - RAIL;
  return !!rear || x > RAIL;
}

export function paintedBelt(
  shape: number,
  rotation: number,
  frame: number,
  frames: number,
): Picture {
  const shift = (frame * CHEVRON * 2) / frames;
  /** From the picture to a conveyor that leads east. */
  const back = (x: number, y: number): [number, number] => {
    let [px, py] = [x - MIDDLE, y - MIDDLE];
    for (let i = 0; i < rotation; i++) [px, py] = [py, -px];
    return [px + MIDDLE, py + MIDDLE];
  };
  const at = (x: number, y: number): Colour => {
    const [bx, by] = back(x, y);
    const on = railAt(shape, bx, by);
    if (on) {
      // Lit from the north-west, whichever way it leads.
      const lit = !railAt(shape, ...back(x - 1.3, y - 1.3));
      const dark = !railAt(shape, ...back(x + 1.3, y + 1.3));
      return scaled(rail(on.along, on.across), lit ? 1.3 : dark ? 0.6 : 1);
    }
    if (!onGround(shape, bx, by)) return [0, 0, 0, 0];
    const [px, py] = [bx - MIDDLE, by - MIDDLE];
    const outside = shape & 1 ? Math.abs(py) > 21 : px < Math.abs(py);
    const [along, off] =
      outside && shape & 2 && py < 0
        ? [py, px]
        : outside && shape & 4 && py > 0
          ? [-py, -px]
          : [px, py];
    // The rails stand higher and shade what lies south-east of them.
    const shaded = [1.5, 3, 4.5].filter((d) => railAt(shape, ...back(x - d * 0.6, y - d))).length;
    return scaled(tread(along - shift, off), 1 - shaded * 0.2);
  };
  const pixels = new Uint8ClampedArray(T * T * 4);
  const parts = [1 / 6, 1 / 2, 5 / 6];
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const sum = [0, 0, 0, 0];
      for (const dy of parts)
        for (const dx of parts) {
          const colour = at(x + dx, y + dy);
          sum[3] = (sum[3] ?? 0) + colour[3];
          for (const c of [0, 1, 2]) sum[c] = (sum[c] ?? 0) + (colour[c] ?? 0) * colour[3];
        }
      const alpha = sum[3] ?? 0;
      if (alpha)
        pixels.set([...sum.slice(0, 3).map((value) => value / alpha), alpha / 9], (y * T + x) * 4);
    }
  return { width: T, height: T, pixels };
}

/** The grain of the slab on the painted Barge Pad. */
const grain =
  (strength: number) =>
  (x: number, y: number): number => {
    const [red, green, blue] = look('barge_pad', 'base')(
      200 + wrap(x, 60) * 3.6,
      215 + wrap(y, 54) * 3.6,
    );
    return 1 + ((red + green + blue) / 130 - 1) * strength;
  };

const BROWN: Material = {
  color: [92, 66, 50],
  shine: 0.7,
  grime: 0.6,
  wear: 0.9,
  pattern: grain(0.6),
};
const PLATE: Material = {
  color: [50, 44, 43],
  shine: 0.5,
  grime: 0.5,
  wear: 0.7,
  pattern: grain(0.8),
};
const BRONZE: Material = { color: [150, 104, 60], shine: 0.9, grime: 0.5, wear: 0.8 };
const BONE: Material = { color: [222, 212, 190], shine: 0.3, grime: 0.3 };
const PIT: Material = { color: [10, 9, 10], shine: 0, grime: 0.2 };
const FLOOR: Material = { color: [40, 36, 36], shine: 0.3, grime: 0.5, wear: 0.4 };
const ABOVE = 14;

const about = (part: Part, quarters: number) => turned(part, quarters, MIDDLE, MIDDLE);
const floor = [box([0, 6, -2], [64, 58, 3], FLOOR, 0.1), box([6, 0, -2], [58, 64, 3], FLOOR, 0.1)];
const openings = [0, 1, 2, 3].map((q) => about(box([40, 15, -2], [70, 49, 17], PIT, 4), q));
const rivets = (z: number, at: number) =>
  [0, 1, 2, 3].map((q) =>
    about(box([at - 2, at - 2, z], [at + 2, at + 2, z + 2.5], BRONZE, 1.8), q),
  );
const arrow = (quarter: number, z: number) =>
  [-6, 6].map((dy) => about(bar([46, 32 + dy, z], [53, 32, z], 2.5, BONE), quarter));

export function paintedSplitter(rotation: number): Picture {
  const parts = [
    ...floor,
    without(box([3, 3, 0], [61, 61, 24], BROWN, 4), ...openings),
    box([7, 7, 22], [57, 57, 26], BRONZE, 3),
    box([9.5, 9.5, 23], [54.5, 54.5, 28], PLATE, 2),
    ...rivets(27, 14),
    box([11, 29.4, 27], [48, 34.6, 30], BONE, 1),
    box([29.4, 16, 27], [34.6, 48, 30], BONE, 1),
    ...[0, 1, 3].flatMap((quarter) => arrow(quarter, 29)),
  ];
  return render({ parts: parts.map((part) => about(part, rotation)) }, T, T, ABOVE);
}

export function paintedJunction(): Picture {
  const parts = [
    ...floor,
    without(box([3, 3, 0], [61, 61, 21], BROWN, 4), ...openings),
    box([2, 16, 19], [62, 48, 26], BRONZE, 3),
    box([4, 19.5, 24], [60, 44.5, 28.5], PLATE, 2),
    box([12, 29.6, 28], [52, 34.4, 31], BONE, 1),
    box([29.6, 5, 20], [34.4, 14, 23], BONE, 1),
    box([29.6, 50, 20], [34.4, 59, 23], BONE, 1),
  ];
  return render({ parts }, T, T, ABOVE);
}
