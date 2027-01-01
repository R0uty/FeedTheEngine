import type { BuildingType } from '../../src/shared/building';
import {
  GROUND_LEVEL,
  heightName,
  RELIEF_SCALE,
  SHADOW_START,
  shadowName,
  shadowPart,
  UPRIGHT,
  UPRIGHT_HEIGHT,
} from '../../src/game/render/reliefSheet';
import type { Picture } from './solid';

// How high each point of a painted building is. The paintings show their southern walls, so such a wall
// rises from its foot at the lower edge to its top further up the picture.

/** In world pixels, 64 to a tile. `x` and `y` go from 0 to 1 over the picture, and `y` down. */
type Height = (x: number, y: number) => number;

const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
const ease = (value: number) => clamp(value) ** 2 * (3 - 2 * clamp(value));
const far = (x: number, y: number, [cx, cy]: readonly [number, number]) =>
  Math.hypot(x - cx, y - cy);

/** 1 inside a circle and 0 outside, with a slope of this width between. */
const inCircle = (
  x: number,
  y: number,
  at: readonly [number, number],
  radius: number,
  slope: number,
) => ease((radius - far(x, y, at)) / slope + 0.5);
/** The same for a rectangle. */
const inBox = (
  x: number,
  y: number,
  [left, top, right, bottom]: readonly [number, number, number, number],
) => ease(Math.min(x - left, right - x, y - top, bottom - y) / 0.01 + 0.5);
/** Of a wall with its foot and its top at these rows. */
const wall = (y: number, foot: number, top: number, height: number) =>
  height * clamp((foot - y) / (foot - top));
/** The upper half of a ball or of a lying cylinder, from 0 at its border to 1. */
const round = (distance: number, radius: number) =>
  Math.sqrt(Math.max(1 - (distance / radius) ** 2, 0));

const engine: Height = (x, y) => {
  const away = far(x, y, [0.5, 0.5]);
  let height = Math.max(wall(y, 0.99, 0.82, 66), 80 * ease((0.31 - away) / 0.05));
  // From the ring down into the mouth, and the ball in it.
  if (away < 0.25) height = 80 - 54 * ease((0.25 - away) / 0.09);
  if (away < 0.145) height = 26 + 26 * round(away, 0.145);
  for (const at of [
    [0.13, 0.11],
    [0.87, 0.11],
    [0.13, 0.78],
    [0.87, 0.78],
  ] as const) {
    height = Math.max(height, 112 * inCircle(x, y, at, 0.105, 0.03));
    if (at[1] > 0.5 && y > at[1] && Math.abs(x - at[0]) < 0.085)
      height = Math.max(height, wall(y, 0.995, 0.84, 108));
  }
  // The gatehouses in the north and the south, and the spikes in the west and the east.
  if (x > 0.37 && x < 0.63 && y > 0.8) height = Math.max(height, wall(y, 0.995, 0.87, 88));
  return Math.max(
    height,
    88 * inBox(x, y, [0.38, 0.05, 0.62, 0.15]),
    74 * inBox(x, y, [0, 0.43, 0.12, 0.58]),
    74 * inBox(x, y, [0.88, 0.43, 1, 0.58]),
  );
};

const core: Height = (x, y) => {
  const away = far(x, y, [0.49, 0.455]);
  let height = Math.max(wall(y, 0.985, 0.8, 42), 50 * inBox(x, y, [0.36, 0, 0.64, 0.16]));
  if (x > 0.38 && x < 0.62 && y > 0.74) height = Math.max(height, wall(y, 0.985, 0.78, 50));
  // The wheel with its rim and its lamp.
  if (away < 0.29)
    height =
      away > 0.22
        ? 50 + 8 * ease(Math.min(0.29 - away, away - 0.22) / 0.02)
        : 50 + 12 * ease((0.1 - away) / 0.05);
  for (const at of [
    [0.13, 0.08],
    [0.86, 0.08],
    [0.13, 0.69],
    [0.86, 0.69],
  ] as const) {
    height = Math.max(height, 72 * inCircle(x, y, at, 0.1, 0.02));
    if (at[1] > 0.5 && y > at[1] && Math.abs(x - at[0]) < 0.105)
      height = Math.max(height, wall(y, 0.985, 0.74, 72));
  }
  return height;
};

const furnace: Height = (x, y) => {
  let height = wall(y, 0.97, 0.56, 46);
  // The boiler lies across behind the door, with a pipe and a small tank behind it.
  if (x > 0.2 && x < 0.72 && y > 0.34 && y < 0.62)
    height = Math.max(height, 46 + 16 * Math.cos(((y - 0.47) / 0.15) * (Math.PI / 2)) ** 2);
  if (x > 0.1 && x < 0.66 && y > 0.2 && y < 0.38) height = Math.max(height, 54);
  for (const post of [0.08, 0.91])
    if (Math.abs(x - post) < 0.085 && y > 0.52) height = Math.max(height, wall(y, 0.975, 0.58, 54));
  // The chimney: its front, and its mouth at the top.
  if (x > 0.7 && x < 0.94 && y < 0.55) height = Math.max(height, 54 + wall(y, 0.55, 0.1, 50));
  return height;
};

/** What a building with four corner posts has in common, with its rows from the north to the south. */
interface Block {
  roof: number;
  posts: number;
  /** How far the posts reach in from the sides. */
  wide: number;
  /** Where the tops of the northern posts end, and where those of the southern ones begin and end. */
  north: number;
  south: readonly [number, number];
}

const block = (x: number, y: number, { roof, posts, wide, north, south }: Block): number => {
  const height = wall(y, 0.99, south[1], roof);
  if (x > wide && x < 1 - wide) return height;
  if (y > south[0]) return Math.max(height, wall(y, 0.99, south[1], posts));
  return y < north ? posts : height;
};

/** How far a place is from a line between two points. Like all lengths here, in widths of the picture. */
function fromLine(
  x: number,
  y: number,
  [ax, ay]: readonly [number, number],
  [bx, by]: readonly [number, number],
): number {
  const [dx, dy] = [bx - ax, by - ay];
  const along = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(x - ax - along * dx, y - ay - along * dy);
}

const arcFurnace: Height = (x, y) => {
  let height = block(x, y, { roof: 40, posts: 52, wide: 0.11, north: 0.13, south: [0.78, 0.87] });
  // The crucible: its rim stands out, and the melt lies below it.
  const away = Math.hypot(x - 0.5, (y - 0.56) * 1.1);
  if (away < 0.365) height = 36 + 16 * ease((away - 0.285) / 0.02);
  // The mast and its three electrodes.
  if (x > 0.38 && x < 0.62 && y < 0.2) height = Math.max(height, 58);
  for (const [from, to] of [
    [
      [0.5, 0.2],
      [0.5, 0.38],
    ],
    [
      [0.2, 0.48],
      [0.3, 0.6],
    ],
    [
      [0.8, 0.48],
      [0.7, 0.6],
    ],
  ] as const) {
    const beside = fromLine(x, y, from, to);
    if (beside < 0.07) height = Math.max(height, 52 + 10 * round(beside, 0.07));
  }
  return height;
};

const soulForge: Height = (x, y) => {
  let height = block(x, y, { roof: 36, posts: 52, wide: 0.07, north: 0.19, south: [0.79, 0.87] });
  // A pipe along each side.
  for (const pipe of [0.085, 0.915])
    if (Math.abs(x - pipe) < 0.075 && y > 0.17 && y < 0.82)
      height = Math.max(height, 36 + 14 * round(x - pipe, 0.075));
  if (x > 0.16 && x < 0.85 && y < 0.1) height = Math.max(height, 60);
  // The press: its block, its piston and its head.
  if (x > 0.2 && x < 0.8 && y > 0.45 && y < 0.72) height = Math.max(height, wall(y, 0.9, 0.68, 58));
  if (x > 0.38 && x < 0.62 && y > 0.25 && y < 0.47)
    height = Math.max(height, 58 + 10 * round(x - 0.5, 0.12));
  return Math.max(height, 78 * inBox(x, y, [0.37, -0.1, 0.63, 0.27]));
};

const researchLab: Height = (x, y) => {
  // It is painted more from the front than the others, so its wall is long.
  let height = Math.min(wall(y, 0.985, 0.63, 54), 30 + 24 * ease(Math.min(x, 1 - x) / 0.09));
  height = Math.min(height, wall(y, 0.985, 0.63, 54));
  // The dome, with its glass on top.
  const away = Math.hypot((x - 0.51) / 0.34, (y - 0.42) / 0.26);
  if (away < 1) height = Math.max(height, 54 + 28 * round(away, 1));
  // The pipe in the west, the chimney behind it, and the spire in the east.
  if (x > 0.1 && x < 0.37 && y > 0.1 && y < 0.36 && (x < 0.2 || y < 0.19))
    height = Math.max(height, 62 + wall(y, 0.36, 0.12, 10));
  if (Math.abs(x - 0.33) < 0.045 && y < 0.2) height = Math.max(height, 72 + wall(y, 0.2, 0.07, 14));
  const slim = y < 0.12 ? 0.045 : 0.075;
  if (Math.abs(x - 0.79) < slim && y < 0.3) height = Math.max(height, 54 + wall(y, 0.3, 0.1, 22));
  return height;
};

const generator: Height = (x, y) => {
  let height = block(x, y, { roof: 34, posts: 46, wide: 0.11, north: 0.13, south: [0.78, 0.87] });
  // The wheel: its rim, the vanes below it and its hub.
  const away = Math.hypot(x - 0.5, (y - 0.48) * 1.07);
  if (away < 0.4)
    height = Math.max(40 + 8 * ease((away - 0.35) / 0.02), 40 + 14 * ease((0.145 - away) / 0.06));
  if (x > 0.35 && x < 0.65 && y < 0.17) height = Math.max(height, 48);
  // The chimney.
  if (x > 0.8 && x < 0.95 && y < 0.17) height = Math.max(height, 46 + wall(y, 0.17, 0.05, 24));
  return height;
};

const infernalGenerator: Height = (x, y) => {
  let height = block(x, y, { roof: 38, posts: 50, wide: 0.11, north: 0.09, south: [0.77, 0.87] });
  // Three drums around the stone.
  if (x > 0.33 && x < 0.67 && y > 0.02 && y < 0.3)
    height = Math.max(height, 38 + 22 * round(y - 0.16, 0.14));
  for (const drum of [0.215, 0.785]) {
    const beside = Math.hypot(x - drum, (y - 0.6) * 1.09);
    if (beside < 0.17) height = Math.max(height, 38 + 20 * round(beside, 0.17));
  }
  const away = Math.hypot(x - 0.5, (y - 0.46) * 1.09);
  if (away < 0.2) height = away > 0.14 ? 64 : 56 + 16 * round(away, 0.14);
  return height;
};

const beacon: Height = (x, y) => {
  let height = block(x, y, { roof: 34, posts: 46, wide: 0.12, north: 0.1, south: [0.76, 0.86] });
  const ring = Math.hypot(x - 0.5, (y - 0.47) * 1.05);
  if (ring < 0.35 && ring > 0.28) height = Math.max(height, 40);
  // The socket, and the tusk that stands in it. It is painted from the front, as a wall is.
  const socket = Math.hypot(x - 0.5, (y - 0.55) * 1.3);
  if (socket < 0.24) height = Math.max(height, 46);
  const up = clamp((0.62 - y) / (0.62 - 0.13));
  const [left, right] = [0.3 + 0.26 * up ** 3.2, 0.675 - 0.055 * up ** 2];
  if (y < 0.63 && y > 0.11 && x > left && x < right) height = Math.max(height, 46 + 44 * up);
  return height;
};

const storage: Height = (x, y) => {
  const height = block(x, y, {
    roof: 42,
    posts: 54,
    wide: 0.115,
    north: 0.07,
    south: [0.64, 0.72],
  });
  // The goods lie deep inside the frame, however many there are.
  if (x > 0.175 && x < 0.825 && y > 0.18 && y < 0.65) return 20;
  return Math.max(height, 48 * inBox(x, y, [0.13, 0.14, 0.87, 0.7]));
};

/** From one height to another, as a share of the way from 0 to 1. */
const between = (from: number, to: number, share: number) => from + (to - from) * clamp(share);

const extractor: Height = (x, y) => {
  let height = block(x, y, { roof: 14, posts: 22, wide: 0.08, north: 0.22, south: [0.75, 0.84] });
  const away = Math.hypot((x - 0.5) / 0.405, (y - 0.565) / 0.265);
  if (away < 1.08) height = away < 1 ? -40 : 16;
  // Pipes in the west and the winch in the east.
  if (x > 0.07 && x < 0.3 && y < 0.34) height = Math.max(height, 30);
  if (x > 0.69 && x < 0.96 && y < 0.27) height = Math.max(height, 34);
  // Three drills hang from arms. They are painted from the front, so the lower in the picture, the deeper.
  for (const side of [0.24, 0.755]) {
    const beside = fromLine(x, y, [0.49, 0.32], [side, 0.46]);
    if (beside < 0.055) height = Math.max(height, between(24, 18, (y - 0.3) / 0.18));
  }
  if (Math.abs(x - 0.49) < 0.05 && y > 0.28 && y < 0.53)
    height = Math.max(height, between(24, 18, (y - 0.3) / 0.18));
  for (const [middle, top, tip, half] of [
    [0.225, 0.48, 0.72, 0.085],
    [0.485, 0.5, 0.84, 0.11],
    [0.76, 0.48, 0.72, 0.085],
  ] as const) {
    const down = (y - top) / (tip - top);
    if (down > 0 && down < 1 && Math.abs(x - middle) < half * (1.05 - 0.75 * down ** 2))
      height = Math.max(height, between(16, -8, down));
  }
  // The drum that carries them.
  if (x > 0.32 && x < 0.66 && y < 0.31)
    height = Math.max(height, between(40, 24, (y - 0.17) / 0.14));
  return height;
};

const deepExtractor: Height = (x, y) => {
  let height = block(x, y, { roof: 30, posts: 44, wide: 0.1, north: 0.17, south: [0.79, 0.87] });
  const away = Math.hypot((x - 0.5) / 0.285, (y - 0.585) / 0.262);
  if (away < 1.09) height = away < 1 ? -56 : 34;
  // Two beams, and the frame that holds the drill.
  for (const beam of [0.175, 0.828])
    if (Math.abs(x - beam) < 0.035 && y > 0.22 && y < 0.8) height = Math.max(height, 44);
  for (const side of [0.2, 0.8])
    if (fromLine(x, y, [0.5, 0.2], [side, 0.47]) < 0.035) height = Math.max(height, 46);
  if (x > 0.12 && x < 0.4 && y < 0.22) height = Math.max(height, 46);
  if (x > 0.63 && x < 0.89 && y < 0.24) height = Math.max(height, 62);
  // The drill goes down as it does in the picture.
  const down = (y - 0.44) / (0.825 - 0.44);
  if (down > 0 && down < 1 && Math.abs(x - 0.5) < 0.2 - 0.13 * down ** 2)
    height = Math.max(height, between(22, -52, down));
  if (Math.hypot((x - 0.5) / 0.14, (y - 0.4) / 0.06) < 1) height = Math.max(height, 30);
  if (Math.abs(x - 0.5) < 0.065 && y < 0.38) height = Math.max(height, between(66, 34, y / 0.38));
  return height;
};

const maw: Height = (x, y) => {
  let height = block(x, y, { roof: 30, posts: 58, wide: 0.19, north: 0.24, south: [0.72, 0.9] });
  // The ring rises towards its teeth, and the throat narrows on its way down.
  const away = Math.hypot(x - 0.5, (y - 0.5) * 1.035);
  if (away < 0.42) height = Math.max(height, between(30, 48, (0.42 - away) / 0.16));
  if (away < 0.26)
    height =
      away > 0.16 ? between(48, 0, (0.26 - away) / 0.1) : between(0, -56, (0.16 - away) / 0.05);
  return height;
};

const demonGate: Height = (x, y) => {
  // It is painted from the front more than the others: a slab, a ring on it, and a post at each corner.
  let height = wall(y, 0.975, 0.93, 14);
  const fall = (foot: number, top: number, from: number) =>
    between(from, 14, (y - top) / (foot - top));
  const across = (x - 0.5) / 0.365;
  if (Math.abs(across) < 1) {
    const half = Math.sqrt(1 - across ** 2);
    const [north, south] = [0.43 - 0.3 * half, 0.45 + 0.27 * half];
    if (y > north) height = Math.max(height, fall(south + 0.09, south, 46));
  }
  const inside = (x - 0.5) / 0.232;
  if (Math.abs(inside) < 1) {
    const half = Math.sqrt(1 - inside ** 2);
    const [north, south] = [0.405 - 0.205 * half, 0.405 + 0.2 * half];
    // Its northern wall is in the picture.
    if (y > north && y < south) height = between(46, -56, (y - north) / 0.16);
  }
  // The steps, and the landing at their top.
  if (x > 0.37 && x < 0.63 && y > 0.74) height = Math.max(height, wall(y, 0.97, 0.83, 44));
  const beside = Math.min(x, 1 - x);
  if (beside > 0.07 && beside < 0.24 && y > 0.08 && y < 0.33)
    height = Math.max(height, fall(0.33, 0.2, 52));
  if (beside < 0.2 && y > 0.74) height = Math.max(height, wall(y, 0.975, 0.83, 52));
  // The claws on the ring. Those in the north stand before nothing, so there all that is painted is claw.
  if (x > 0.2 && x < 0.8 && y < 0.17) height = between(50, 76, (0.17 - y) / 0.14);
  // The others from their roots to their tips, as they are east of the middle.
  const claws: [readonly [number, number], readonly [number, number]][] = [
    [
      [0, 0.67],
      [0, 0.53],
    ],
    [
      [0.285, 0.32],
      [0.25, 0.2],
    ],
    [
      [0.275, 0.5],
      [0.23, 0.38],
    ],
    [
      [0.17, 0.62],
      [0.12, 0.49],
    ],
  ];
  for (const [root, tip] of claws) {
    const up = clamp((root[1] - y) / (root[1] - tip[1]));
    if (fromLine(Math.abs(x - 0.5), y, root, tip) < between(0.05, 0.03, up))
      height = Math.max(height, between(50, 68, up));
  }
  return height;
};

const assembler: Height = (x, y) => {
  let height = block(x, y, { roof: 32, posts: 42, wide: 0.085, north: 0.09, south: [0.8, 0.87] });
  // The floor lies inside the walls, and on it all that works there.
  if (x < 0.085 || x > 0.91 || y < 0.1 || y > 0.83) return height;
  height = 8;
  // The cogs turn in place, so their height is that of a disc.
  for (const [at, wide, high] of [
    [[0.235, 0.315], 0.158, 0.144],
    [[0.18, 0.585], 0.192, 0.182],
  ] as const) {
    if (x < 0.108 || Math.hypot((x - at[0]) / wide, (y - at[1]) / high) > 1) continue;
    height = Math.max(height, 18 + 8 * ease((0.065 - far(x, y, at)) / 0.03));
  }
  for (const piston of [0.695, 0.835])
    if (Math.abs(x - piston) < 0.055 && y < 0.44)
      height = Math.max(height, 14 + 12 * round(x - piston, 0.055));
  for (const spool of [0.205, 0.8])
    if (Math.abs(x - spool) < 0.085 && y < 0.185) height = Math.max(height, 34);
  // The bench, and the arm that reaches over it.
  if (x > 0.58 && x < 0.91 && y > 0.61) height = Math.max(height, wall(y, 0.84, 0.76, 20));
  if (Math.hypot((x - 0.43) / 0.08, (y - 0.6) / 0.08) < 1) height = Math.max(height, 20);
  for (const [from, to, low, high] of [
    [[0.415, 0.52], [0.5, 0.33], 24, 38],
    [[0.5, 0.33], [0.7, 0.445], 38, 34],
    [[0.7, 0.445], [0.745, 0.52], 34, 30],
  ] as const) {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const along = ((x - from[0]) * dx + (y - from[1]) * dy) / (dx * dx + dy * dy);
    if (fromLine(x, y, from, to) < 0.047) height = Math.max(height, between(low, high, along));
  }
  if (x > 0.665 && x < 0.82 && y > 0.49 && y < 0.645)
    height = Math.max(height, between(32, 22, (y - 0.5) / 0.145));
  return height;
};

const demonForge: Height = (x, y) => {
  let height = block(x, y, { roof: 46, posts: 62, wide: 0.13, north: 0, south: [0.79, 0.88] });
  const beside = Math.min(x, 1 - x);
  // Two chimneys with their fronts below them, and a horn behind each.
  if (beside < 0.33 && y < 0.2) height = 82;
  if (beside > 0.02 && beside < 0.2 && y > 0.08 && y < 0.4)
    height = Math.max(height, between(96, 46, (y - 0.21) / 0.19));
  // The crown, from which the hammer hangs.
  if (x > 0.36 && x < 0.64 && y < 0.32)
    height = Math.max(height, between(98, 62, (y - 0.16) / 0.16));
  // The mouth, and the anvil in it.
  const away = (wide: number, high: number) => Math.hypot((x - 0.5) / wide, (y - 0.565) / high);
  if (away(0.33, 0.285) < 1) height = Math.max(height, 54);
  if (away(0.255, 0.215) < 1) {
    height = between(54, -40, (1 - away(0.255, 0.215)) / 0.25);
    if (Math.abs(x - 0.5) < 0.17 && y > 0.6 && y < 0.735) height = Math.max(height, 4);
  }
  if (Math.abs(x - 0.5) < 0.045 && y > 0.15 && y < 0.52) height = Math.max(height, 72);
  // The head of the hammer shows its front.
  if (Math.abs(x - 0.5) < 0.205 && y > 0.495 && y < 0.655)
    height = Math.max(height, between(66, 34, (y - 0.6) / 0.055));
  // Three tusks in front of it. Only those in the east are listed.
  for (const [root, tip] of [
    [
      [0.33, 0.76],
      [0.235, 0.6],
    ],
    [
      [0.225, 0.84],
      [0.145, 0.66],
    ],
    [
      [0, 0.84],
      [0, 0.69],
    ],
  ] as const) {
    const up = clamp((root[1] - y) / (root[1] - tip[1]));
    if (fromLine(Math.abs(x - 0.5), y, root, tip) < between(0.05, 0.022, up))
      height = Math.max(height, between(54, 62, up));
  }
  // The gate.
  if (Math.abs(x - 0.5) < 0.18 && y > 0.81) height = Math.max(height, wall(y, 0.99, 0.87, 56));
  return height;
};

/** A low box over the conveyor. */
const splitter: Height = (x, y) =>
  x < 0.04 || x > 0.955 || y < 0.07 ? 0 : wall(y, 0.95, 0.76, 20);
/** The same with a bridge across. */
const junction: Height = (x, y) => {
  if (x < 0.02 || x > 0.95 || y < 0.08) return 0;
  const box = wall(y, 0.95, 0.79, 14);
  return y > 0.215 ? Math.max(box, wall(y, 0.645, 0.57, 24)) : box;
};

const pole: Height = (_, y) => UPRIGHT_HEIGHT * (1 - y);

/** The buildings that stand up. */
export const RAISED: Partial<Record<BuildingType, Height>> = {
  engine,
  core,
  furnace,
  arc_furnace: arcFurnace,
  soul_forge: soulForge,
  research_lab: researchLab,
  generator,
  infernal_generator: infernalGenerator,
  ward: beacon,
  storage,
  extractor,
  deep_extractor: deepExtractor,
  maw,
  gate: demonGate,
  assembler,
  demon_forge: demonForge,
  splitter,
  junction,
  power_pole: pole,
  infernal_pole: pole,
};

/** The light comes from the north-west, so for each pixel up a shadow reaches so far. */
const SHADOW = { x: 0.62, y: 0.45 } as const;
/** From 0 to 255. */
const DARKEST = 150;
/** A shadow is less dark than this beside a wall that the light falls on, and at the foot of a southern one. */
const FAINT = 100;
/** Paintings are nowhere fully solid, but this much hides a shadow. From 0 to 255. */
const SOLID = 225;
/** In pixels of the sheet, three times over. */
const BLUR = 2;

/** Both pictures of every raised building. Each holds for all frames and stages of its building. */
export function reliefPictures(
  sprites: readonly { name: string; picture: Picture }[],
): { name: string; picture: Picture; parts?: Part[] }[] {
  return Object.entries(RAISED).flatMap(([type, height]) => {
    const art = outlineOf(
      sprites
        .filter(({ name }) => name === type || name.startsWith(`${type}-`))
        .map(({ picture }) => picture),
    );
    const heightAt = (x: number, y: number) =>
      height((x + 0.5) / art.width, (y + 0.5) / art.height);
    const isUpright = UPRIGHT.has(type);
    const shade = shadow(art, heightAt, isUpright);
    const nothing = { x: 0, y: 0, w: 0, h: 0 };
    return [
      { name: heightName(type), picture: heights(art, heightAt) },
      {
        name: shadowName(type),
        picture: shade,
        parts: seenOf(shade, isUpright ? nothing : hiddenBy(art), art, type),
      },
    ];
  });
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A piece of a picture that is drawn on its own. */
export interface Part extends Box {
  name: string;
}

/** How solid a building is at each pixel, from 0 to 255. */
interface Outline {
  width: number;
  height: number;
  /** As much as in the fullest of its pictures. */
  solid: Uint8ClampedArray;
  /** As much as in the emptiest of them. */
  always: Uint8ClampedArray;
}

function outlineOf(pictures: readonly Picture[]): Outline {
  const [{ width, height } = { width: 0, height: 0 }] = pictures;
  const solid = new Uint8ClampedArray(width * height);
  const always = new Uint8ClampedArray(width * height).fill(255);
  for (const picture of pictures) {
    if (picture.width !== width || picture.height !== height)
      throw new Error('The pictures of a building differ in size.');
    solid.forEach((most, i) => {
      const alpha = picture.pixels[i * 4 + 3] ?? 0;
      solid[i] = Math.max(most, alpha);
      always[i] = Math.min(always[i] ?? 0, alpha);
    });
  }
  return { width, height, solid, always };
}

/** Red says how high it is there, and green how solid. */
function heights({ width, height, solid }: Outline, heightAt: Height): Picture {
  const [w, h] = [Math.ceil(width / RELIEF_SCALE), Math.ceil(height / RELIEF_SCALE)];
  const pixels = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [left, top] = [x * RELIEF_SCALE, y * RELIEF_SCALE];
      const middle = (RELIEF_SCALE - 1) / 2;
      const at = (y * w + x) * 4;
      pixels[at] = Math.round(heightAt(left + middle, top + middle) + GROUND_LEVEL);
      let sum = 0;
      for (let v = 0; v < RELIEF_SCALE; v++)
        for (let u = 0; u < RELIEF_SCALE; u++)
          if (left + u < width) sum += solid[(top + v) * width + left + u] ?? 0;
      pixels[at + 1] = sum / RELIEF_SCALE ** 2;
      pixels[at + 3] = 255;
    }
  return { width: w, height: h, pixels };
}

function shadow({ width, height, solid }: Outline, heightAt: Height, isUpright: boolean): Picture {
  // Room for the highest there may be.
  const [w, h] = [width, height].map((side) =>
    Math.ceil((side + SHADOW_START + 120) / RELIEF_SCALE),
  ) as [number, number];
  let dark = new Float32Array(w * h);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if ((solid[y * width + x] ?? 0) < 128) continue;
      const most = heightAt(x, y);
      // There is nothing below what only leans.
      for (let up = isUpright ? most : 0; up <= most; up += RELIEF_SCALE) {
        const column = Math.floor((SHADOW_START + x + up * SHADOW.x) / RELIEF_SCALE);
        const row = Math.floor((SHADOW_START + y + up * SHADOW.y) / RELIEF_SCALE);
        dark[row * w + column] = 1;
      }
    }
  // Hardly for something thin, or nothing of it would be left.
  const [rounds, reach] = isUpright ? [1, 1] : [3, BLUR];
  for (let round = 0; round < rounds; round++)
    dark = blurred(blurred(dark, w, h, 1, 0, reach), w, h, 0, 1, reach);
  // No longer than it is dark: without a graphics card, empty borders cost as much as the rest.
  let [right, bottom] = [0, 0];
  dark.forEach((share, i) => {
    if (share * DARKEST < 1) return;
    right = Math.max(right, (i % w) + 1);
    bottom = Math.max(bottom, Math.floor(i / w) + 1);
  });
  const pixels = new Uint8ClampedArray(right * bottom * 4);
  for (let y = 0; y < bottom; y++)
    for (let x = 0; x < right; x++)
      pixels[(y * right + x) * 4 + 3] = Math.round((dark[y * w + x] ?? 0) * DARKEST);
  return { width: right, height: bottom, pixels };
}

/**
 * The largest box of the picture of a shadow that its building always covers. It keeps off the borders
 * of the building, where smaller copies of the picture mix what is hidden with what is not.
 */
function hiddenBy({ width, height, always }: Outline): Box {
  const margin = 2;
  const start = SHADOW_START / RELIEF_SCALE;
  const [w, h] = [Math.floor(width / RELIEF_SCALE), Math.floor(height / RELIEF_SCALE)];
  const isCovered = (x: number, y: number) => {
    for (let v = 0; v < RELIEF_SCALE; v++)
      for (let u = 0; u < RELIEF_SCALE; u++)
        if ((always[(y * RELIEF_SCALE + v) * width + x * RELIEF_SCALE + u] ?? 0) < SOLID)
          return false;
    return true;
  };
  let best: Box = { x: 0, y: 0, w: 0, h: 0 };
  // How many rows are covered without a gap, from this one up.
  const rows = new Array<number>(w).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) rows[x] = isCovered(x, y) ? (rows[x] ?? 0) + 1 : 0;
    for (let from = 0; from < w; from++) {
      let least = Infinity;
      for (let x = from; x < w; x++) {
        least = Math.min(least, rows[x] ?? 0);
        if (least === 0) break;
        const wide = x - from + 1;
        if (wide * least > best.w * best.h) best = { x: from, y: y - least + 1, w: wide, h: least };
      }
    }
  }
  return {
    x: start + best.x + margin,
    y: start + best.y + margin,
    w: Math.max(best.w - 2 * margin, 0),
    h: Math.max(best.h - 2 * margin, 0),
  };
}

/**
 * What lies around the hidden box, without empty borders, in as few pieces as possible: without a
 * graphics card each one costs time. In the north and the west, where the light comes from, there is
 * often no more than a faint fringe. Such a piece is left out.
 */
function seenOf(
  { width, height, pixels }: Picture,
  hidden: Box,
  art: Outline,
  type: string,
): Part[] {
  const [east, south] = [hidden.x + hidden.w, hidden.y + hidden.h];
  const around: [number, number, number, number][] = [
    [east, 0, width, height],
    [0, south, east, height],
    [0, 0, east, hidden.y],
    [0, hidden.y, hidden.x, south],
  ];
  const start = SHADOW_START / RELIEF_SCALE;
  const isCovered = (x: number, y: number) => {
    const [u, v] = [(x - start) * RELIEF_SCALE, (y - start) * RELIEF_SCALE];
    if (u < 0 || v < 0 || u >= art.width || v >= art.height) return false;
    return (art.always[v * art.width + u] ?? 0) >= SOLID;
  };
  const parts: Part[] = [];
  for (const [x0, y0, x1, y1] of around) {
    let [left, top, right, bottom] = [x1, y1, x0, y0];
    let darkest = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const dark = pixels[(y * width + x) * 4 + 3] ?? 0;
        if (dark === 0) continue;
        if (!isCovered(x, y)) darkest = Math.max(darkest, dark);
        [left, top] = [Math.min(left, x), Math.min(top, y)];
        [right, bottom] = [Math.max(right, x + 1), Math.max(bottom, y + 1)];
      }
    if (darkest < FAINT) continue;
    // One more, as neighbouring pixels are mixed.
    [left, top] = [Math.max(left - 1, x0), Math.max(top - 1, y0)];
    [right, bottom] = [Math.min(right + 1, x1), Math.min(bottom + 1, y1)];
    const name = shadowPart(type, parts.length);
    parts.push({ name, x: left, y: top, w: right - left, h: bottom - top });
  }
  return parts;
}

/** The mean of each pixel and its neighbours in one direction. */
function blurred(
  from: Float32Array,
  w: number,
  h: number,
  dx: number,
  dy: number,
  reach: number,
): Float32Array<ArrayBuffer> {
  const to = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let step = -reach; step <= reach; step++) {
        const [nx, ny] = [x + step * dx, y + step * dy];
        if (nx >= 0 && ny >= 0 && nx < w && ny < h) sum += from[ny * w + nx] ?? 0;
      }
      to[y * w + x] = sum / (2 * reach + 1);
    }
  return to;
}
