import { ENGINE_STAGES } from '../../src/data/engine.ts';
import type { DepositResource } from '../../src/data/resources.ts';
import { POWER_KINDS, type PowerKind } from '../../src/shared/building.ts';
import type { ItemId } from '../../src/shared/items.ts';
import {
  ball,
  bar,
  box,
  column,
  gear,
  noise,
  plank,
  ring,
  splinter,
  turned,
  without,
  type Material,
  type Part,
  type Picture,
  type Scene,
  type Vec,
} from './solid.ts';

// Every building and item, built from solid shapes. Colours: docs/ART_DIRECTION.md.

export interface Sprite {
  name: string;
  scene: Scene;
  /** Drawn like this instead of from the scene. */
  draw?: () => Picture;
  /** Ground it takes, in pixels. */
  size: number;
  /** Room above the ground for what stands up. */
  above: number;
}

const T = 64;

// Materials

const seams =
  (step: number, dark = 0.6) =>
  (x: number, y: number, z: number) => {
    const near = (v: number) => Math.abs((((v % step) + step) % step) - step / 2);
    return Math.min(near(x), near(y), near(z + step / 2)) < 0.8 ? dark : 1;
  };
const IRON: Material = { color: [62, 62, 68], shine: 0.5, grime: 0.5, wear: 0.6 };
const DARK: Material = { color: [30, 30, 34], shine: 0.4, grime: 0.4, wear: 0.4 };
const SLAB: Material = { color: [52, 49, 48], grime: 0.7, wear: 0.3, pattern: seams(32, 0.7) };
const PIT: Material = { color: [10, 9, 10], shine: 0, grime: 0.2 };
const BRONZE: Material = { color: [128, 92, 54], shine: 0.6, grime: 0.55, wear: 0.7 };
const BRASS: Material = { color: [176, 132, 74], shine: 0.9, grime: 0.4, wear: 0.8 };
const COPPER: Material = { color: [79, 125, 109], shine: 0.5, grime: 0.6, wear: 0.3 };
const BONE: Material = { color: [222, 212, 190], shine: 0.3, grime: 0.3 };
const BRICK: Material = {
  color: [84, 72, 68],
  shine: 0.05,
  grime: 0.8,
  pattern: (x, y, z) => {
    const row = Math.floor(z / 6);
    const along = (x + y + (row % 2) * 7) % 14;
    return z % 6 < 1 || (along + 14) % 14 < 1 ? 0.5 : 1;
  },
};
const fire = (glow = 1): Material => ({
  color: [255, 150, 56],
  grime: 0.9,
  glow: glow * 1.5,
});
const WHITE_HOT: Material = { color: [255, 226, 180], grime: 0.1, glow: 1.6 };
const ORANGE: Vec = [255, 132, 48];

const CRYSTAL: Material = {
  color: [132, 188, 222],
  shine: 1.3,
  grime: 0.35,
  wear: 0.5,
  glow: 0.12,
};
const COLD: Vec = [96, 170, 230];
const cold = (glow: number): Material => ({ color: [112, 186, 240], grime: 0.6, glow });

// What is left of the dead shines pale, without a colour of its own.
const PALE: Vec = [206, 216, 196];
const pale = (glow: number): Material => ({ color: PALE, grime: 0.25, glow });
const BLOOD: Vec = [214, 36, 40];
/** Infernal power, and nothing else. */
const blood = (glow: number): Material => ({ color: [196, 30, 36], grime: 0.5, glow });
const BLACK_STEEL: Material = { color: [40, 40, 48], shine: 1.3, grime: 0.2, wear: 0.35 };

const rivets = (points: readonly (readonly [number, number])[], z: number, radius = 2): Part[] =>
  points.map(([x, y]) => ball([x, y, z], radius, BRASS));

/** The slab under a machine of so many tiles. It fills its ground, so shadows fall on it. */
function slab(tiles: number): Part[] {
  const s = tiles * T;
  const near = 7;
  return [
    box([1, 1, 0], [s - 1, s - 1, 5], SLAB),
    ...rivets(
      [
        [near, near],
        [s - near, near],
        [near, s - near],
        [s - near, s - near],
      ],
      5,
      2.4,
    ),
  ];
}

const steps = (count: number) => Array.from({ length: count }, (_, i) => i);

// Buildings

/** Three arms with teeth turn in a pit. A third of a turn looks like the start again. */
function extractor(phase: number, working: boolean): Scene {
  const c = T;
  const turn = (phase * 2 * Math.PI) / 3 + 0.3;
  const arms = steps(3).flatMap((i): Part[] => {
    const a = turn + (i * 2 * Math.PI) / 3;
    const at = (r: number, z: number, d = 0): Vec => [
      c + Math.cos(a + d) * r,
      c + Math.sin(a + d) * r,
      z,
    ];
    return [
      bar(at(6, 22), at(33, 15), 5, BRONZE),
      ball(at(33, 14), 7, IRON),
      ...[-0.17, 0, 0.17].map((d) => bar(at(38, 13, d), at(42, 9, d), 2, BONE)),
    ];
  });
  return {
    parts: [
      ...slab(2).map((part) => without(part, column([c, c, 2], 46, 40, PIT))),
      column([c, c, 0], 46, 3, PIT),
      column([c, c, 4], 53, 15, IRON, { hole: 45 }),
      ring([c, c, 15], 49, 2.5, BRONZE),
      ...arms,
      column([c, c, 4], 12, 28, DARK),
      column([c, c, 26], 9, 33, BRASS, { top: 6 }),
      // The motor and its pipe.
      box([6, 92, 4], [40, 122, 26], IRON),
      box([10, 96, 25], [36, 118, 29], BRONZE),
      bar([38, 112, 12], [92, 116, 12], 4, COPPER),
      bar([92, 116, 12], [110, 98, 14], 4, COPPER),
      // Posts in the other corners.
      ...(
        [
          [15, 15],
          [113, 15],
          [113, 113],
        ] as const
      ).flatMap(([x, y]) => [
        column([x, y, 4], 8, 30, IRON, { top: 6 }),
        column([x, y, 29], 7, 33, BRONZE),
      ]),
      box([18, 104, 28], [28, 111, 31], working ? fire(0.9) : PIT, 1),
    ],
  };
}

function furnace(phase: number, working: boolean): Scene {
  const heat = working ? 0.85 + 0.15 * Math.sin(phase * 2 * Math.PI) : 0;
  const flicker = (x: number, y: number, z: number) =>
    0.55 + 0.9 * noise(x / 6, y / 6 + phase * 4, z / 6 - phase * 4);
  const flame: Material = working ? { ...fire(heat), grime: 0, pattern: flicker } : PIT;
  return {
    parts: [
      ...slab(2),
      without(box([12, 26, 4], [104, 110, 42], BRICK, 3), box([38, 84, 4], [78, 130, 27], PIT, 8)),
      box([40, 82, 4], [76, 90, 26], flame, 6),
      box(
        [42, 90, 4],
        [74, 112, 6],
        working ? { ...fire(heat * 0.55), pattern: flicker } : DARK,
        1,
      ),
      // The stone arch around the mouth.
      without(box([31, 104, 4], [85, 115, 37], IRON, 4), box([39, 90, 0], [77, 130, 27], PIT, 8)),
      // Iron bands and the roof.
      box([9, 34, 30], [107, 40, 45], BRONZE),
      box([9, 70, 30], [107, 76, 45], BRONZE),
      box([28, 42, 40], [70, 68, 46], IRON),
      ...steps(4).map((i) =>
        box([34 + i * 9, 45, 44], [39 + i * 9, 65, 47], working ? fire(heat * 0.8) : PIT, 0.5),
      ),
      // The chimney.
      column([95, 45, 4], 19, 58, BRICK, { top: 15, hole: 9 }),
      column([95, 45, 55], 18, 62, IRON, { hole: 10 }),
      column([95, 45, 30], 10, 52, working ? fire(heat * 0.7) : PIT),
      ...rivets(
        [
          [16, 37],
          [16, 73],
          [100, 73],
        ],
        45,
      ),
      bar([18, 112, 8], [18, 96, 30], 4, COPPER),
    ],
    lamps: working ? [{ at: [58, 116, 14], color: ORANGE, reach: 60 * (0.8 + heat * 0.3) }] : [],
  };
}

/** Teeth of the wheels mesh, and a quarter turn of the big one ends where it began. */
function assembler(phase: number, working: boolean): Scene {
  const s = 3 * T;
  const big = (phase * Math.PI) / 2;
  const wall = (from: Vec, to: Vec) => box(from, to, IRON, 3);
  const press = 26 + 10 * Math.abs(Math.cos(phase * Math.PI));
  return {
    parts: [
      ...slab(3),
      box([14, 14, 4], [s - 14, s - 14, 8], PIT),
      wall([8, 8, 4], [s - 8, 20, 30]),
      wall([8, s - 20, 4], [s - 8, s - 8, 26]),
      wall([8, 8, 4], [20, s - 8, 28]),
      wall([s - 20, 8, 4], [s - 8, s - 8, 28]),
      box([10, 11, 28], [s - 10, 17, 33], BRONZE),
      box([10, s - 17, 24], [s - 10, s - 11, 29], BRONZE),
      gear([78, 84, 10], 44, 24, { teeth: 16, spokes: 4, turn: big, tooth: 8 }, BRONZE),
      column([78, 84, 8], 11, 32, DARK),
      column([78, 84, 30], 7, 36, BRASS),
      gear(
        [142, 108, 12],
        20,
        27,
        { teeth: 8, spokes: 0, turn: -2 * big + Math.PI / 8 + 0.36, tooth: 8 },
        IRON,
      ),
      column([142, 108, 8], 7, 32, BRASS),
      gear([106, 148, 10], 18, 22, { teeth: 8, spokes: 0, turn: -2 * big + 0.55, tooth: 8 }, BRASS),
      column([106, 148, 8], 6, 28, DARK),
      // The press.
      box([126, 24, 4], [170, 66, 16], IRON),
      column([148, 45, 14], 15, press, BRONZE),
      column([148, 45, 14], 8, press + 6, BRASS),
      box([124, 40, 4], [130, 50, 46], IRON),
      box([166, 40, 4], [172, 50, 46], IRON),
      box([122, 38, 43], [174, 52, 50], IRON),
      // Corner towers.
      ...(
        [
          [16, 16],
          [s - 16, 16],
          [16, s - 16],
          [s - 16, s - 16],
        ] as const
      ).flatMap(([x, y]) => [
        column([x, y, 4], 12, 36, IRON, { top: 10 }),
        column([x, y, 35], 11, 40, BRONZE),
        column([x, y, 39], 5, 43, working ? fire(0.8) : PIT),
      ]),
      bar([30, 168, 14], [82, 168, 14], 5, COPPER),
      bar([30, 168, 14], [30, 130, 14], 5, COPPER),
    ],
  };
}

function arcFurnace(phase: number, working: boolean): Scene {
  const s = 3 * T;
  const [cx, cy] = [96, 104];
  const rods = [
    [cx, cy - 26],
    [cx - 24, cy + 14],
    [cx + 24, cy + 14],
  ] as const;
  const melt: Material = working
    ? {
        ...fire(0.95),
        grime: 0,
        pattern: (x, y) => 0.45 + 1.1 * noise(x / 8 + phase * 3, y / 8, phase * 2),
      }
    : { ...PIT, color: [38, 34, 33], grime: 0.8 };
  const bolts = !working
    ? []
    : rods.flatMap(([x, y], i): Part[] => {
        const frame = Math.round(phase * 6);
        const jump = (k: number) => (noise(frame * 7.3 + i * 3.1, k * 5.7) - 0.5) * 22;
        const target: Vec = [cx + jump(1), cy + jump(2), 24];
        const middle: Vec = [(x + target[0]) / 2 + jump(3), (y + target[1]) / 2 + jump(4), 30];
        return [bar([x, y, 32], middle, 1.6, WHITE_HOT), bar(middle, target, 1.3, WHITE_HOT)];
      });
  return {
    parts: [
      ...slab(3),
      // The crucible.
      column([cx, cy, 4], 72, 34, IRON, { top: 66, hole: 52, round: 3 }),
      ring([cx, cy, 34], 60, 5, BRONZE),
      column([cx, cy, 4], 53, 22, melt),
      ...steps(12).map((i) => {
        const a = (i * Math.PI) / 6;
        return box(
          [cx + Math.cos(a) * 70 - 5, cy + Math.sin(a) * 70 - 5, 4],
          [cx + Math.cos(a) * 70 + 5, cy + Math.sin(a) * 70 + 5, 30],
          DARK,
        );
      }),
      // The electrodes hang from arms at the back.
      ...rods.flatMap(([x, y]) => [
        column([x, y, 28], 7, 62, DARK, { round: 2 }),
        column([x, y, 50], 10, 57, COPPER),
        column([x, y, 26], 6, 31, working ? WHITE_HOT : DARK),
      ]),
      box([26, 10, 4], [s - 26, 30, 50], IRON, 3),
      box([22, 8, 48], [s - 22, 32, 56], BRONZE),
      ...rods.map(([x, y]) => bar([x, 24, 54], [x, y, 54], 4, COPPER)),
      ...steps(5).map((i) => box([46 + i * 21, 28, 14], [58 + i * 21, 33, 40], DARK, 1)),
      ...bolts,
      // Gas pipes.
      column([20, 26, 4], 13, 66, IRON, { top: 11, hole: 6 }),
      column([s - 20, 26, 4], 13, 66, IRON, { top: 11, hole: 6 }),
      bar([20, 40, 12], [20, 160, 12], 5, COPPER),
      bar([s - 20, 40, 12], [s - 20, 160, 12], 5, COPPER),
      box([84, 170, 4], [108, 186, 18], working ? fire(0.7) : DARK, 3),
      without(
        box([76, 172, 4], [116, 184, 25], IRON, 3),
        box([84, 150, 0], [108, 200, 18], PIT, 3),
      ),
    ],
    lamps: working ? [{ at: [cx, cy, 40], color: ORANGE, reach: 85 }] : [],
  };
}

/** A tower over a deep shaft. A quarter turn of the bit looks like the start again. */
function deepExtractor(phase: number, working: boolean): Scene {
  const s = 3 * T;
  const c = s / 2;
  const turn = (phase * Math.PI) / 2;
  const corners = [
    [30, 30],
    [s - 30, 30],
    [30, s - 30],
    [s - 30, s - 30],
  ] as const;
  const shaft = column([c, c, 0], 58, 40, PIT);
  return {
    parts: [
      ...slab(3).map((part) => without(part, shaft)),
      // Something glimmers at the bottom.
      column([c, c, 0], 58, 2, {
        ...PIT,
        ...(working && {
          color: [70, 128, 172],
          glow: 0.5,
          pattern: (x, y) => 0.12 + 1.6 * Math.max(noise(x / 9, y / 9, 7) - 0.45, 0) * 2,
        }),
      }),
      column([c, c, 4], 68, 16, IRON, { hole: 56 }),
      ring([c, c, 16], 62, 3.5, COPPER),
      // The bit: a spiral of teeth around a thick shaft.
      ...steps(4).flatMap((i): Part[] => {
        const a = turn + (i * Math.PI) / 2;
        const at = (r: number, d: number, z: number): Vec => [
          c + Math.cos(a + d) * r,
          c + Math.sin(a + d) * r,
          z,
        ];
        return [
          plank(at(8, 0, 14), at(46, 0.35, 8), 13, 7, BRONZE),
          ball(at(47, 0.35, 9), 7, IRON),
          bar(at(50, 0.2, 9), at(54, 0.1, 6), 2.4, BONE),
        ];
      }),
      column([c, c, 4], 15, 52, DARK),
      gear([c, c, 34], 27, 43, { teeth: 12, spokes: 4, turn, tooth: 6 }, BRASS),
      // Four legs carry the motor above it.
      ...corners.flatMap(([x, y]) => [
        box([x - 14, y - 14, 4], [x + 14, y + 14, 16], IRON, 3),
        bar([x, y, 14], [c + (x - c) * 0.32, c + (y - c) * 0.32, 66], 6, IRON),
        ball([x, y, 17], 6, BRASS),
      ]),
      column([c, c, 58], 30, 74, IRON, { top: 26, round: 3 }),
      ring([c, c, 74], 25, 3, BRONZE),
      column([c, c, 72], 13, 86, COPPER, { top: 9 }),
      column([c, c, 85], 6, 90, working ? cold(1.3) : DARK),
      // What it brings up leaves in the middle of the east side.
      box([s - 42, c - 16, 4], [s - 6, c + 16, 22], IRON, 3),
      box([s - 38, c - 9, 20], [s - 8, c + 9, 25], working ? cold(0.7) : DARK, 2),
      bar([40, 30, 12], [s - 40, 30, 12], 5, COPPER),
      bar([30, 40, 12], [30, s - 40, 12], 5, COPPER),
    ],
    lamps: working ? [{ at: [c, c, 14], color: COLD, reach: 62 }] : [],
  };
}

/** A wheel with blades under an open cage. An eighth of a turn looks like the start again. */
function generator(phase: number, working: boolean): Scene {
  const [cx, cy] = [58, 62];
  const turn = (phase * Math.PI) / 4;
  return {
    parts: [
      ...slab(2),
      column([cx, cy, 4], 50, 26, IRON, { hole: 41, round: 3 }),
      ring([cx, cy, 27], 46, 4, COPPER),
      column([cx, cy, 4], 42, 8, PIT),
      ...steps(8).map((i): Part => {
        const a = turn + (i * Math.PI) / 4;
        const at = (r: number, d: number, z: number): Vec => [
          cx + Math.cos(a + d) * r,
          cy + Math.sin(a + d) * r,
          z,
        ];
        return bar(at(12, 0, 17), at(36, 0.35, 15), 4.5, i % 2 ? BRONZE : BRASS);
      }),
      column([cx, cy, 6], 14, 27, DARK),
      column([cx, cy, 26], 9, 32, BRASS, { top: 6 }),
      // The firebox and its chimney.
      without(
        box([82, 88, 4], [122, 122, 30], BRICK, 3),
        box([90, 110, 4], [114, 130, 20], PIT, 5),
      ),
      box([91, 108, 4], [113, 114, 19], working ? fire(1) : PIT, 4),
      column([108, 30, 4], 15, 56, IRON, { top: 11, hole: 7 }),
      column([108, 30, 52], 14, 60, BRONZE, { hole: 8 }),
      bar([108, 46, 14], [108, 92, 14], 6, COPPER),
      bar([20, 112, 10], [80, 112, 10], 5, COPPER),
      ...steps(3).map((i) => column([24 + i * 17, 112, 4], 7, 22, i % 2 ? BONE : COPPER)),
    ],
    lamps: working ? [{ at: [102, 122, 12], color: ORANGE, reach: 40 }] : [],
  };
}

/**
 * A sealed press between two cylinders. The seam between its jaws shows the power it runs on: pale
 * with normal power, red with infernal power.
 */
function soulForge(phase: number, power: PowerKind | null): Scene {
  const s = 3 * T;
  const c = s / 2;
  const breath = 0.5 + 0.5 * Math.cos(phase * 2 * Math.PI);
  const light = (glow: number): Material =>
    power === null ? DARK : power === 'infernal' ? blood(glow) : pale(glow * 0.8);
  const lift = power === null ? 0 : 5 * breath;
  return {
    parts: [
      ...slab(3),
      // A low vault with a slit all around.
      box([22, 22, 4], [s - 22, s - 22, 24], { ...IRON, pattern: seams(35) }, 5),
      box([31, 31, 20], [s - 31, s - 31, 28], light(0.3 + 0.4 * breath), 3),
      box([41, 41, 24 + lift], [s - 41, s - 41, 38 + lift], { ...BLACK_STEEL, wear: 0.6 }, 5),
      box([54, 54, 36 + lift], [s - 54, s - 54, 43 + lift], BRONZE, 3),
      // Columns hold the lid at its corners.
      ...(
        [
          [26, 26],
          [s - 26, 26],
          [26, s - 26],
          [s - 26, s - 26],
        ] as const
      ).flatMap(([x, y]) => [
        column([x, y, 4], 15, 50, IRON, { top: 12 }),
        column([x, y, 48], 11, 58, BRONZE, { top: 7 }),
        ball([x, y, 59], 5, BONE),
      ]),
      // A window in the lid, barred.
      column([c, c, 40 + lift], 27, 51 + lift, IRON, { hole: 19 }),
      column([c, c, 40 + lift], 19, 47 + lift, light(1.2)),
      ...[-11, 0, 11].map((d) =>
        box([c + d - 2, c - 20, 47 + lift], [c + d + 2, c + 20, 52 + lift], DARK, 1),
      ),
      ring([c, c, 51 + lift], 23, 3, BRASS),
      // Pipes on both sides.
      bar([12, 44, 14], [12, s - 44, 14], 6, COPPER),
      bar([s - 12, 44, 14], [s - 12, s - 44, 14], 6, COPPER),
      ...[60, 96, 132].flatMap((y) => [
        box([8, y - 5, 4], [28, y + 5, 20], IRON, 2),
        box([s - 28, y - 5, 4], [s - 8, y + 5, 20], IRON, 2),
      ]),
    ],
    lamps:
      power === null
        ? []
        : [{ at: [c, c, 70], color: power === 'infernal' ? BLOOD : PALE, reach: 80 }],
  };
}

/** Three drums around a red heart. A third of a turn looks like the start again. */
function infernalGenerator(phase: number, working: boolean): Scene {
  const s = 3 * T;
  const c = s / 2;
  const turn = (phase * 2 * Math.PI) / 3;
  const at = (r: number, a: number, z: number): Vec => [
    c + Math.cos(a) * r,
    c + Math.sin(a) * r,
    z,
  ];
  return {
    parts: [
      ...slab(3),
      column([c, c, 4], 84, 24, { ...IRON, color: [48, 47, 53] }, { top: 78, hole: 62, round: 3 }),
      ring([c, c, 25], 71, 4.5, BRONZE),
      column(
        [c, c, 4],
        63,
        9,
        working
          ? { ...blood(0.42), pattern: (x, y) => 0.35 + 0.9 * noise(x / 10, y / 10, 5) }
          : PIT,
      ),
      // The rotor.
      ...steps(3).flatMap((i): Part[] => {
        const a = turn + (i * 2 * Math.PI) / 3;
        return [
          plank(at(18, a, 20), at(56, a + 0.5, 15), 15, 6, BLACK_STEEL),
          bar(at(20, a, 25), at(54, a + 0.5, 20), 2, working ? blood(1.1) : DARK),
        ];
      }),
      column([c, c, 6], 25, 44, IRON, { top: 21, round: 3 }),
      column([c, c, 40], 15, 50, working ? blood(1.4) : DARK, { top: 11 }),
      ...steps(6).map((i) => {
        const a = (i * Math.PI) / 3 + 0.2;
        return bar(at(23, a, 30), at(10, a, 58), 2.6, BRONZE);
      }),
      column([c, c, 56], 12, 61, BRASS, { top: 8 }),
      // Drums of fuel at the corners.
      ...(
        [
          [24, 24],
          [s - 24, 24],
          [24, s - 24],
          [s - 24, s - 24],
        ] as const
      ).flatMap(([x, y]) => [
        column([x, y, 4], 19, 46, IRON, { top: 17, round: 3 }),
        ring([x, y, 18], 19, 2.4, BRONZE),
        ring([x, y, 36], 18, 2.4, BRONZE),
        column([x, y, 44], 8, 51, working ? blood(0.9) : DARK, { top: 6 }),
      ]),
    ],
    lamps: working ? [{ at: [c, c, 62], color: BLOOD, reach: 95 }] : [],
  };
}

/** A chain hanging between two points, every other link on its edge. */
function chain(from: Vec, to: Vec, sag: number, radius = 4): Part[] {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const count = Math.max(Math.round(long / (radius * 2.6)), 2);
  const at = (t: number): Vec => [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t,
    from[2] + (to[2] - from[2]) * t - sag * 4 * t * (1 - t),
  ];
  return steps(count).map((i) =>
    i % 2
      ? bar(at(i / count), at((i + 1) / count), radius * 0.55, BRONZE)
      : bar(at((i + 0.1) / count), at((i + 0.9) / count), radius, { ...IRON, shine: 0.9 }),
  );
}

/** A tooth that narrows to its tip. */
const fang = (from: Vec, to: Vec, radius: number): Part[] =>
  steps(5).map((i) => {
    const at = (t: number): Vec => [
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t,
      // Curved downwards.
      from[2] + (to[2] - from[2]) * t * t,
    ];
    return bar(at(i / 5), at((i + 1) / 5), radius * (1 - i * 0.19), BONE);
  });

/** Dark crust over something red: `heat` from 0 to 1 at a place says how much of it shows. */
const cracked =
  (scale: number, heat: (x: number, y: number) => number, drift = 0) =>
  (x: number, y: number) => {
    const line = 1 - Math.min(Math.abs(noise(x / scale, y / scale, 3 + drift) - 0.5) * 9, 1);
    const cloud = noise(x / (scale * 2.5), y / (scale * 2.5), 8 + drift);
    return heat(x, y) * (0.16 + cloud * 0.4 + line * 0.75);
  };

/** A mouth in the ground, held by chains. Its teeth close once in a round, and stay shut at rest. */
function maw(phase: number, working: boolean): Scene {
  const s = 5 * T;
  const c = s / 2;
  const open = working ? 0.5 + 0.5 * Math.cos(phase * 2 * Math.PI) : 0;
  const around = (r: number, a: number, z: number): Vec => [
    c + Math.cos(a) * r,
    c + Math.sin(a) * r,
    z,
  ];
  const pit = column([c, c, 0], 112, 60, PIT);
  const throat: Material = working
    ? {
        ...blood(0.7),
        grime: 0,
        pattern: cracked(14, (x, y) =>
          Math.max(1.7 - (Math.hypot(x - c, y - c) / 108) * 1.4, 0.15),
        ),
      }
    : { ...PIT, color: [26, 14, 15], grime: 0.8 };
  const pillars = [
    [34, 34],
    [s - 34, 34],
    [34, s - 34],
    [s - 34, s - 34],
  ] as const;
  return {
    parts: [
      ...slab(5).map((part) => without(part, pit)),
      column([c, c, 0], 112, 2, throat),
      // Steps down into it.
      column([c, c, 0], 118, 14, BLACK_STEEL, { hole: 100, round: 3 }),
      column([c, c, 4], 134, 24, { ...IRON, pattern: seams(37) }, { hole: 114, round: 3 }),
      ring([c, c, 25], 124, 5, BRONZE),
      ...steps(20).map((i) => ball(around(129, (i * Math.PI) / 10, 25), 3.2, BRASS)),
      // Ten jaws of black steel with teeth of bone.
      ...steps(10).flatMap((i): Part[] => {
        const a = (i * Math.PI) / 5 + Math.PI / 10;
        const reach = 30 + (i % 2) * 7 + open * 52;
        return [
          plank(around(124, a, 22), around(reach + 26, a, 42), 27, 9, BLACK_STEEL),
          plank(around(120, a, 30), around(reach + 34, a, 49), 7, 4, BRONZE),
          ...fang(around(reach + 30, a, 42), around(reach - 6, a, 24), 8),
        ];
      }),
      // The chains that keep it here.
      ...pillars.flatMap(([x, y]) => {
        const a = Math.atan2(y - c, x - c);
        return [
          box([x - 25, y - 25, 4], [x + 25, y + 25, 20], IRON, 4),
          column([x, y, 18], 17, 62, IRON, { top: 14, round: 2 }),
          ring([x, y, 40], 16, 3, BRONZE),
          column([x, y, 60], 15, 67, BRONZE, { top: 12 }),
          ball([x, y, 70], 8, working ? blood(1.2) : DARK),
          ...chain([x, y, 54], around(126, a - 0.16, 28), 7, 5),
          ...chain([x, y, 54], around(126, a + 0.16, 28), 7, 5),
        ];
      }),
      // Where it is fed, and where it gives.
      ...[0, s - 34].map((x) => box([x + 2, c - 22, 4], [x + 32, c + 22, 24], IRON, 3)),
      box([6, c - 13, 22], [30, c + 13, 27], working ? pale(0.8) : DARK, 2),
      box([s - 30, c - 13, 22], [s - 6, c + 13, 27], BRONZE, 2),
    ],
    lamps: working
      ? [
          { at: [c, c, 40], color: BLOOD, reach: 95 + 30 * open },
          ...pillars.map(([x, y]) => ({ at: [x, y, 84] as Vec, color: BLOOD, reach: 26 })),
        ]
      : [],
  };
}

/** A furnace in a cage of ribs, with a hammer for a heart, and horns for chimneys. */
function demonForge(phase: number, working: boolean): Scene {
  const s = 6 * T;
  const c = s / 2;
  // Falls fast and rises slowly.
  const lift = working ? 34 * (phase < 0.2 ? 1 - phase / 0.2 : (phase - 0.2) / 0.8) ** 1.4 : 0;
  const struck = working ? Math.max(1 - phase * 2.4, 0) : 0;
  const heart: Material = working
    ? {
        ...blood(0.62 + struck * 0.35),
        grime: 0,
        pattern: cracked(17, () => 1, Math.sin(phase * 2 * Math.PI) * 0.2),
      }
    : { ...PIT, color: [28, 16, 17], grime: 0.8 };
  const melt: Material = working
    ? { ...fire(0.95), grime: 0, pattern: (x, y) => 0.55 + 0.8 * noise(x / 8, y / 8 - phase * 3) }
    : PIT;
  return {
    parts: [
      ...slab(6),
      // The hull, open at the top.
      without(
        box([34, 48, 4], [s - 34, s - 40, 52], { ...BLACK_STEEL, pattern: seams(44) }, 9),
        box([64, 78, 16], [s - 64, s - 76, 90], PIT, 10),
      ),
      box([62, 76, 10], [s - 62, s - 74, 22], heart, 4),
      box([30, 44, 4], [s - 30, 58, 58], IRON, 4),
      box([28, 42, 56], [s - 28, 60, 63], BRONZE, 3),
      box([30, s - 54, 4], [s - 30, s - 34, 44], IRON, 4),
      box([28, s - 56, 42], [s - 28, s - 32, 48], BRONZE, 3),
      // Ribs from both sides, which do not quite meet.
      ...steps(5).flatMap((i) =>
        [-1, 1].flatMap((d): Part[] => {
          const y = 92 + i * 47;
          return [
            bar([c + d * 164, y, 14], [c + d * 142, y, 62], 9, IRON),
            bar([c + d * 142, y, 62], [c + d * 92, y, 86], 8, BLACK_STEEL),
            bar([c + d * 92, y, 86], [c + d * 52, y, 84], 5.5, BLACK_STEEL),
            ball([c + d * 142, y, 64], 10, BRONZE),
            ...fang([c + d * 54, y, 84], [c + d * 34, y, 74], 5),
          ];
        }),
      ),
      // The anvil and the hammer.
      column([c, c - 6, 10], 46, 32, IRON, { top: 38, round: 3 }),
      column([c, c - 6, 30], 30, 36, working ? fire(0.6 + struck * 0.8) : DARK),
      column([c, c - 6, 38 + lift], 34, 74 + lift, { ...BLACK_STEEL, wear: 0.7 }, { round: 4 }),
      ring([c, c - 6, 50 + lift], 34, 4, BRONZE),
      column([c, c - 6, 72 + lift], 19, 96 + lift, IRON, { top: 15 }),
      column([c, c - 6, 94 + lift], 10, 100 + lift, working ? blood(1.4) : DARK),
      // Horns.
      ...[-1, 1].flatMap((d): Part[] => {
        const x = c + d * 126;
        return [
          column([x, 62, 4], 32, 74, IRON, { top: 26, round: 4 }),
          ring([x, 62, 62], 27, 4, BRONZE),
          bar([x, 62, 70], [x + d * 12, 60, 112], 17, BLACK_STEEL),
          bar([x + d * 12, 60, 112], [x + d * 8, 58, 142], 12, BLACK_STEEL),
          bar([x + d * 8, 58, 142], [x - d * 2, 57, 160], 6.5, BONE),
        ];
      }),
      // The mouth where the steel runs out.
      without(
        box([c - 58, s - 66, 4], [c + 58, s - 22, 62], { ...IRON, wear: 0.4 }, 6),
        box([c - 38, s - 50, 8], [c + 38, s, 44], PIT, 12),
      ),
      box([c - 38, s - 52, 4], [c + 38, s - 24, 14], melt, 3),
      ...steps(5).map((i) =>
        bar([c - 30 + i * 15, s - 27, 46], [c - 30 + i * 15, s - 25, 30], 3.6, BONE),
      ),
      // Fetters at every corner.
      ...(
        [
          [24, 104],
          [s - 24, 104],
          [30, s - 28],
          [s - 30, s - 28],
        ] as const
      ).flatMap(([x, y], i) => {
        const inward = x < c ? 1 : -1;
        return [
          column([x, y, 4], 18, 40, IRON, { top: 15, round: 2 }),
          column([x, y, 38], 14, 46, BRONZE, { top: 10 }),
          ...chain([x, y, 40], [x + inward * 62, y + (i < 2 ? 40 : -52), 74], 8, 5),
        ];
      }),
    ],
    lamps: working
      ? [
          { at: [c, c, 60], color: BLOOD, reach: 130 },
          { at: [c, s - 14, 22], color: ORANGE, reach: 70 },
          ...(struck > 0
            ? [{ at: [c, c + 34, 44] as Vec, color: ORANGE, reach: 60 * struck }]
            : []),
        ]
      : [],
  };
}

/** A pale stone in a turning ring. A quarter turn looks like the start again. */
function ward(phase: number, working: boolean): Scene {
  const c = T;
  const turn = (phase * Math.PI) / 2 + 0.35;
  const stone: Material = { color: [150, 146, 136], shine: 0.1, grime: 0.6, wear: 0.3 };
  const light = working ? pale(1.2) : DARK;
  return {
    parts: [
      ...slab(2),
      column([c, c, 4], 52, 13, IRON, { top: 49, round: 2 }),
      ring([c, c, 13], 45, 3, BRONZE),
      column([c, c, 12], 25, 24, IRON, { top: 21 }),
      box([c - 12, c - 9, 22], [c + 12, c + 9, 84], stone, 3),
      box([c - 8, c - 6, 82], [c + 8, c + 6, 95], stone, 3),
      box([c - 2.5, c + 7, 32], [c + 2.5, c + 10.5, 78], light, 1),
      ...[38, 52, 66].map((z) => ball([c, c + 9, z], 4.6, light)),
      ring([c, c, 44], 36, 3, BRASS),
      ...steps(4).flatMap((i): Part[] => {
        const a = turn + (i * Math.PI) / 2;
        const at = (r: number, z: number): Vec => [c + Math.cos(a) * r, c + Math.sin(a) * r, z];
        return [
          column(at(36, 32), 7, 58, BONE, { top: 5 }),
          bar(at(14, 44), at(34, 44), 2.2, BRONZE),
        ];
      }),
      ...(
        [
          [17, 17],
          [2 * T - 17, 17],
          [17, 2 * T - 17],
          [2 * T - 17, 2 * T - 17],
        ] as const
      ).flatMap(([x, y]) => [
        column([x, y, 4], 8, 26, BLACK_STEEL, { top: 6 }),
        ball([x, y, 28], 4.5, light),
      ]),
    ],
    lamps: working ? [{ at: [c, c + 26, 70], color: PALE, reach: 58 }] : [],
  };
}

/** `level` from 0, empty, to 4, full. */
function storage(level: number): Scene {
  const s = 2 * T;
  const crate = (x: number, y: number, z: number): Part[] => [
    box([x, y, z], [x + 26, y + 26, z + 13], { ...BRONZE, color: [104, 78, 50], shine: 0.1 }, 2),
    box([x + 10, y - 0.5, z], [x + 16, y + 26.5, z + 14], IRON, 1),
  ];
  const places = [
    [24, 24, 6],
    [78, 78, 6],
    [78, 24, 6],
    [24, 78, 6],
    [51, 51, 6],
    [51, 24, 6],
    [24, 51, 6],
    [78, 51, 6],
    [51, 78, 6],
    [36, 38, 19],
    [66, 66, 19],
    [64, 36, 19],
    [36, 66, 19],
  ] as const;
  return {
    parts: [
      ...slab(2),
      without(
        box([7, 7, 4], [s - 7, s - 7, 30], IRON, 3),
        box([19, 19, 7], [s - 19, s - 19, 60], PIT),
      ),
      ...[
        [6, 6],
        [s - 26, 6],
        [6, s - 26],
        [s - 26, s - 26],
      ].map(([x = 0, y = 0]) => box([x, y, 4], [x + 20, y + 20, 36], BRONZE, 3)),
      ...places.slice(0, [0, 3, 6, 9, 13][level]).flatMap(([x, y, z]) => crate(x, y, z)),
      // A gauge at the front, so that the level also shows from afar.
      ...steps(4).map((i) =>
        box([38 + i * 14, s - 9, 12], [48 + i * 14, s - 5, 24], i < level ? BONE : PIT, 1),
      ),
    ],
  };
}

function powerPole(): Scene {
  const c = T / 2;
  return {
    parts: [
      box([12, 12, 0], [52, 52, 6], SLAB, 2),
      box([19, 19, 5], [45, 45, 13], IRON, 2),
      column([c, c, 10], 7, 74, BRONZE, { top: 4 }),
      box([8, 29, 62], [56, 35, 67], BRONZE),
      box([15, 29.5, 50], [49, 34.5, 54], BRONZE),
      ...[10, 54].map((x) => column([x, c, 66], 4, 75, COPPER)),
      ball([c, c, 77], 5, BONE),
      bar([20, 20, 10], [c, c, 40], 2, IRON),
      bar([44, 44, 10], [c, c, 40], 2, IRON),
      bar([44, 20, 10], [c, c, 40], 2, IRON),
      bar([20, 44, 10], [c, c, 40], 2, IRON),
    ],
  };
}

/** Two horns instead of the crossbeams of the other kind, so that its outline tells them apart. */
function infernalPole(): Scene {
  const c = T / 2;
  return {
    parts: [
      box([12, 12, 0], [52, 52, 6], SLAB, 2),
      column([c, c, 5], 15, 14, BLACK_STEEL, { top: 12 }),
      column([c, c, 10], 7, 72, BLACK_STEEL, { top: 5 }),
      ...[-1, 1].flatMap((d) => [
        bar([c, c, 50], [c + 17 * d, c, 60], 3.6, BLACK_STEEL),
        bar([c + 17 * d, c, 60], [c + 21 * d, c, 80], 2.8, BLACK_STEEL),
        ring([c, c, 30 + 8 * d], 9, 2, BRONZE),
      ]),
      ball([c, c, 77], 6.5, blood(1)),
      ...steps(4).map((i) => {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        return bar(
          [c + Math.cos(a) * 18, c + Math.sin(a) * 18, 7],
          [c + Math.cos(a) * 6, c + Math.sin(a) * 6, 26],
          3,
          IRON,
        );
      }),
    ],
  };
}

/** What the dead Engine is made of. */
const STILL_IRON: Material = { color: [58, 68, 82], shine: 0.8, grime: 0.45, wear: 0.8 };
const SNOW: Material = { color: [150, 158, 168], shine: 0.1, grime: 0.15 };
const ICE: Material = { color: [120, 146, 164], shine: 1, grime: 0.3, wear: 0.4 };

/** A flat field with a cross to land on, a gallery around it and a beacon in each corner. */
function bargePad(): Scene {
  const s = 4 * T;
  const c = s / 2;
  const mark: Material = { color: [170, 160, 138], shine: 0.1, grime: 0.7 };
  return {
    parts: [
      ...slab(4),
      box([12, 12, 4], [s - 12, s - 12, 12], IRON, 4),
      box([26, 26, 8], [s - 26, s - 26, 14], { ...DARK, pattern: seams(34, 0.55) }, 2),
      ring([c, c, 13], 72, 2.6, mark),
      box([c - 44, c - 4, 12], [c + 44, c + 4, 15], mark, 0.8),
      box([c - 4, c - 44, 12], [c + 4, c + 44, 15], mark, 0.8),
      ...steps(4).flatMap((q) =>
        [
          // A crane arm lies along every side.
          bar([60, 19, 18], [s - 60, 19, 18], 4.5, COPPER),
          ...steps(4).map((i) => box([66 + i * 36, 12, 10], [80 + i * 36, 26, 22], BRONZE, 2)),
          box([10, 10, 4], [44, 44, 26], IRON, 4),
          box([14, 14, 25], [40, 40, 31], BRONZE, 2),
          column([27, 27, 30], 9, 46, DARK, { top: 7 }),
          ball([27, 27, 48], 6, fire(0.55)),
        ].map((part) => turned(part, q, c, c)),
      ),
    ],
  };
}

/** A hull of black iron between four furnaces that hold it up. */
function barge(): Scene {
  const s = 4 * T;
  const c = s / 2;
  const hull: Material = { color: [50, 49, 54], shine: 0.6, grime: 0.5, wear: 0.7 };
  return {
    parts: [
      box([54, 76, 10], [s - 54, s - 76, 40], hull, 10),
      box([66, 86, 36], [s - 66, s - 86, 50], { ...IRON, pattern: seams(22) }, 4),
      // The prow, and the bridge at the other end.
      ...[-1, 1].map((side) =>
        plank([s - 66, c + side * 34, 24], [s - 24, c + side * 5, 30], 22, 22, hull),
      ),
      plank([s - 74, c, 36], [s - 24, c, 38], 14, 10, BRONZE),
      bar([s - 26, c, 34], [s - 10, c, 44], 4, BONE),
      box([62, c - 30, 40], [92, c + 30, 72], IRON, 4),
      box([60, c - 32, 70], [94, c + 32, 76], BRONZE, 2),
      box([90, c - 22, 54], [95, c + 22, 64], fire(0.7), 1),
      // What it carries, under a net of chains.
      ...steps(3).flatMap((i) => [
        box([104 + i * 27, 94, 48], [126 + i * 27, 124, 66], i % 2 ? BRONZE : BRICK, 2),
        box([104 + i * 27, 132, 48], [126 + i * 27, 162, 62], i % 2 ? DARK : COPPER, 2),
      ]),
      ...[0, 1].flatMap((side) =>
        [66, s - 74].flatMap((x): Part[] => {
          const y = side ? s - 62 : 62;
          return [
            column([x, y, 4], 21, 40, IRON, { top: 17, round: 3 }),
            ring([x, y, 38], 17, 4, BRONZE),
            column([x, y, 30], 13, 42, fire(1)),
            bar([x, y, 26], [x, c, 34], 8, DARK),
          ];
        }),
      ),
    ],
  };
}

/** A basket of coals in a cage, with a hood that throws the heat down and out. */
function heater(phase: number, working: boolean): Scene {
  const c = T;
  const heat = working ? 0.85 + 0.15 * Math.sin(phase * 2 * Math.PI) : 0;
  const coals: Material = working
    ? {
        ...fire(heat),
        grime: 0,
        pattern: (x, y, z) => 0.4 + 1.1 * noise(x / 6, y / 6 + phase * 3, z / 6 - phase * 4),
      }
    : { ...PIT, color: [32, 30, 32], grime: 0.8 };
  return {
    parts: [
      ...slab(2),
      column([c, c, 4], 50, 13, IRON, { top: 46, round: 3 }),
      ring([c, c, 14], 44, 3, BRONZE),
      column([c, c, 10], 36, 28, coals, { top: 28 }),
      ...steps(9).map((i) => {
        const a = (i * 2 * Math.PI) / 9;
        const at = (r: number, z: number): Vec => [c + Math.cos(a) * r, c + Math.sin(a) * r, z];
        return bar(at(43, 12), at(33, 40), 3, DARK);
      }),
      ring([c, c, 40], 33, 4, BRASS),
      // The hood stands on three legs at the back.
      ...[-0.9, 0, 0.9].map((d) => {
        const a = d - Math.PI / 2;
        return bar(
          [c + Math.cos(a) * 46, c + Math.sin(a) * 46, 8],
          [c + Math.cos(a) * 17, c + Math.sin(a) * 17 - 6, 66],
          4,
          IRON,
        );
      }),
      column([c, 48, 58], 22, 68, COPPER, { top: 12 }),
      column([c, 48, 66], 11, 84, IRON, { hole: 7 }),
      ring([c, 48, 84], 10, 2.4, BRONZE),
    ],
    lamps: working ? [{ at: [c, c + 6, 34], color: ORANGE, reach: 72 * heat }] : [],
  };
}

/** The same kind of Engine as at home, long cold. One corner has fallen, and the ice has it. */
function deadEngine(): Scene {
  const s = 8 * T;
  const c = s / 2;
  const fallen = [
    box([s - 150, -40, 26], [s + 40, 150, 400], PIT, 26),
    ball([c + 120, c + 128, 96], 66, PIT),
    ball([96, s - 70, 128], 62, PIT),
  ];
  const chill = (color: Vec): Vec =>
    [0, 1, 2].map(
      (i) => (color[i] ?? 0) * 0.62 + ([104, 122, 140][i] ?? 0) * 0.3,
    ) as unknown as Vec;
  const roll = (i: number, salt: number) => noise(i * 7.31 + 3, salt * 5.17 + 1);
  return {
    parts: [
      ...engine(9, false).parts.map((part) => {
        const { color, ...rest } = part.material;
        // Whatever shone is dark.
        const cooled = {
          ...part,
          material: rest.glow ? PIT : { ...rest, color: chill(color) },
        };
        return without(cooled, ...fallen);
      }),
      // Snow in the maw, in the yard and against the walls.
      column([c, c, 4], 105, 26, {
        ...SNOW,
        pattern: (x, y) => 0.55 + 0.6 * noise(x / 34, y / 34, 4) + 0.12 * noise(x / 5, y / 5, 9),
      }),
      ball([c - 34, c - 40, -8], 48, SNOW),
      ball([c + 46, c + 34, -12], 54, SNOW),
      ...steps(22).map((i) => {
        const a = (i * 2 * Math.PI) / 22 + roll(i, 1);
        const r = 176 + roll(i, 2) * 74;
        const size = 34 + roll(i, 3) * 46;
        const x = Math.min(Math.max(c + Math.cos(a) * r, size * 0.8), s - size * 0.8);
        const y = Math.min(Math.max(c + Math.sin(a) * r, size * 0.8), s - size * 0.8);
        return ball([x, y, -size * 0.55], size, SNOW);
      }),
      // Rubble where the tower stood.
      ...steps(9).map((i) => {
        const [x, y] = [s - 126 + roll(i, 5) * 100, 24 + roll(i, 6) * 96];
        const d = 9 + roll(i, 7) * 15;
        return box([x - d, y - d, 4], [x + d, y + d, 16 + d], i % 3 ? IRON : BRONZE, 3);
      }),
      // Ice has grown through it.
      ...steps(14).map((i) => {
        const a = roll(i, 8) * 9;
        const r = 90 + roll(i, 9) * 120;
        const at: Vec = [c + Math.cos(a) * r, c + Math.sin(a) * r, 4];
        return splinter(at, 9 + roll(i, 10) * 12, 40 + roll(i, 11) * 74, ICE);
      }),
    ],
  };
}

function core(): Scene {
  const s = 4 * T;
  const c = s / 2;
  const light: Material = { color: [226, 226, 214], grime: 0.2, glow: 1.1 };
  return {
    parts: [
      ...slab(4),
      box([14, 14, 4], [s - 14, s - 14, 24], IRON, 4),
      box([20, 20, 22], [s - 20, s - 20, 28], BRONZE, 2),
      box([34, 34, 24], [s - 34, s - 34, 46], { ...IRON, pattern: seams(26) }, 4),
      box([38, 38, 44], [s - 38, s - 38, 49], BRONZE, 2),
      box([46, 46, 46], [s - 46, s - 46, 52], { ...DARK, pattern: seams(23, 0.5) }, 2),
      column([c, c, 46], 66, 70, IRON, { top: 58, round: 3 }),
      ring([c, c, 70], 56, 4, BRONZE),
      column([c, c, 60], 40, 74, PIT),
      column([c, c, 68], 26, 88, IRON, { top: 20 }),
      column([c, c, 86], 14, 96, light, { top: 8 }),
      ...steps(8).map((i) => {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const at = (r: number, z: number): Vec => [c + Math.cos(a) * r, c + Math.sin(a) * r, z];
        return bar(at(52, 72), at(20, 84), 4, BRONZE);
      }),
      // Lit slots on every side and corner towers.
      ...steps(4).flatMap((q) =>
        steps(5).map((i) =>
          turned(box([72 + i * 24, s - 36, 28], [80 + i * 24, s - 32, 42], light, 1), q, c, c),
        ),
      ),
      ...steps(4).flatMap((q) =>
        [
          box([10, 10, 4], [46, 46, 54], IRON, 4),
          box([8, 8, 52], [48, 48, 58], BRONZE, 2),
          column([28, 28, 56], 12, 72, DARK, { top: 3 }),
        ].map((part) => turned(part, q, c, c)),
      ),
    ],
    lamps: [{ at: [c, c, 110], color: [210, 214, 220], reach: 70 }],
  };
}

/**
 * Every completed stage opens the maw wider. The first four light three of the twelve channels each,
 * two more raise a crown of Crystal around the heart: first half of it, then all. The next three light
 * its valves pale, then the outer ring, then blades of Soulsteel stand between the ribs. After that
 * chains from the towers bind the heart, teeth close around it, and four horns rise. The last three
 * use what came from the other Engine: plates of its iron on the wall, fire in their seams, and a
 * second row of teeth inside the first.
 * `awake` is how it looks at the height of its breath.
 */
function engine(stage: number, awake: boolean): Scene {
  const s = 8 * T;
  const c = s / 2;
  const maw = Math.min(34 + stage * 15, 94 + stage, 103);
  const crown = steps(12).filter((i) => stage >= 6 || (stage === 5 && i % 2 === 0));
  const heat = awake ? 1 : 0;
  const around = (r: number, a: number, z: number): Vec => [
    c + Math.cos(a) * r,
    c + Math.sin(a) * r,
    z,
  ];
  // White-hot in the middle, with a dark crust that cracks towards the edge.
  const ember: Material = awake
    ? {
        color: [255, 138, 46],
        grime: 0,
        glow: 1.5,
        pattern: (x, y) => {
          const r = Math.hypot(x - c, y - c) / maw;
          const crack = Math.abs(noise(x / 11, y / 11, 3) - 0.5) * 2;
          const crust = Math.min(crack * 3.2, 1);
          return Math.max(1.75 - r * 1.1, 0.25) * (1.15 - crust * Math.min(r * 0.95, 0.9));
        },
      }
    : { ...PIT, color: [30, 22, 19], grime: 0.9 };
  return {
    parts: [
      box([1, 1, 0], [s - 1, s - 1, 8], SLAB, 2),
      // The outer wall, with gates in the middle of each tile.
      without(
        box([10, 10, 4], [s - 10, s - 10, 44], { ...IRON, color: [48, 48, 53] }, 4),
        box([44, 44, 10], [s - 44, s - 44, 80], PIT, 4),
      ),
      box([44, 44, 4], [s - 44, s - 44, 12], {
        ...DARK,
        color: [24, 23, 25],
        pattern: seams(32, 0.4),
      }),
      // Pipes around the heart, under the ribs, with valves between them.
      ring([c, c, 16], 176, 6, COPPER),
      ring([c, c, 15], 194, 4, { ...IRON, color: [50, 50, 55] }),
      ...steps(12).flatMap((i): Part[] => {
        const a = (i * Math.PI) / 6 - Math.PI / 2;
        return [
          column(around(176, a, 8), 13, 28, IRON, { top: 11 }),
          column(around(176, a, 26), 8, 33, BRASS, { top: 5 }),
          ...(stage >= 7 ? [ball(around(176, a, 37), 8, pale(awake ? 1 : 0.25))] : []),
          bar(around(176, a, 16), around(150, a, 16), 6, COPPER),
        ];
      }),
      ...steps(4).flatMap((q) =>
        [
          box([12, 14, 42], [s - 12, 22, 48], BRONZE, 2),
          ...steps(7).map((i) => box([T * i + 54, 6, 4], [T * i + 74, 38, 56], IRON, 3)),
          ...steps(7).map((i) => box([T * i + 52, 4, 54], [T * i + 76, 40, 60], BRONZE, 2)),
          ...steps(6).map((i) => box([T * i + 84, 5, 10], [T * i + 108, 12, 34], PIT, 5)),
        ].map((part) => turned(part, q, c, c)),
      ),
      // Corner towers with stacks.
      ...steps(4).flatMap((q) =>
        [
          box([6, 6, 4], [80, 80, 72], { ...IRON, pattern: seams(37) }, 5),
          box([4, 4, 70], [82, 82, 78], BRONZE, 3),
          column([43, 43, 74], 30, 112, IRON, { top: 24, hole: 15, round: 3 }),
          column([43, 43, 108], 28, 116, BRONZE, { hole: 16 }),
          column([43, 43, 60], 16, 98, stage > 0 && awake ? fire(0.5) : PIT),
        ].map((part) => turned(part, q, c, c)),
      ),
      // Ribs from the wall to the heart, with a channel on each.
      ...steps(12).flatMap((i): Part[] => {
        const a = (i * Math.PI) / 6 - Math.PI / 2 + Math.PI / 12;
        const lit = i < stage * 3;
        return [
          plank(around(218, a, 22), around(138, a, 54), 15, 9, { ...IRON, color: [46, 46, 51] }),
          plank(around(212, a, 33), around(140, a, 64), 9, 3, BRONZE),
          plank(
            around(206, a, 36),
            around(143, a, 66),
            5,
            2.5,
            lit ? fire(0.4 + heat * 0.55) : PIT,
          ),
        ];
      }),
      // The heart: rings, blades that close over the maw, and what is below.
      column([c, c, 4], 150, 62, IRON, { top: 138, hole: 104, round: 5 }),
      ring([c, c, 64], 130, 8, BRONZE),
      ring([c, c, 58], 108, 7, DARK),
      column([c, c, 4], 106, 14, ember),
      ...steps(12).map((i): Part => {
        const a = (i * Math.PI) / 6;
        const tip = around(maw + 4, a + 0.5, 34);
        return plank(around(112, a, 52), tip, 21, 3, {
          ...IRON,
          color: [54, 52, 56],
          shine: 0.25,
          wear: 0.3,
        });
      }),
      ...steps(24).map((i) => {
        const a = (i * Math.PI) / 12;
        return ball(around(130, a, 72), 4, BRASS);
      }),
      ...crown.flatMap((i): Part[] => {
        const a = (i * Math.PI) / 6;
        const stone = { ...CRYSTAL, glow: awake ? 0.45 : 0.1 };
        return [
          column(around(146, a, 56), 13, 68, BRONZE, { top: 11 }),
          splinter(around(146, a, 66), 11, stage >= 6 ? 116 : 100, stone),
          splinter(around(146, a + 0.075, 64), 7, 86, stone),
          splinter(around(146, a - 0.075, 64), 6, 80, stone),
        ];
      }),
      ...(stage >= 6 ? [ring([c, c, 66], 117, 3.5, cold(awake ? 1.1 : 0.35))] : []),
      ...(stage >= 8 ? [ring([c, c, 24], 194, 3.5, pale(awake ? 0.9 : 0.25))] : []),
      ...(stage >= 9
        ? steps(12).flatMap((i): Part[] => {
            const a = (i * Math.PI) / 6;
            return [
              plank(around(200, a, 18), around(166, a, 104), 13, 6, BLACK_STEEL),
              bar(around(204, a, 24), around(170, a, 104), 1.8, pale(awake ? 1.1 : 0.3)),
            ];
          })
        : []),
      ...(stage >= 10
        ? steps(4).flatMap((i): Part[] => {
            const a = (i * Math.PI) / 2 + Math.PI / 4;
            return [
              ...[-0.05, 0.05].flatMap((d) =>
                chain(around(272, a + d * 0.6, 92), around(140, a + d * 2, 74), 14, 7),
              ),
              column(around(136, a, 60), 17, 82, BLACK_STEEL, { top: 13 }),
              ball(around(136, a, 84), 8, pale(awake ? 1.1 : 0.3)),
            ];
          })
        : []),
      ...(stage >= 11
        ? steps(24).flatMap((i): Part[] => {
            const a = (i * Math.PI) / 12 + Math.PI / 24;
            const long = i % 2 ? 40 : 28;
            return fang(around(114, a, 70), around(112 - long, a, 58), 6.5);
          })
        : []),
      ...(stage >= 12
        ? steps(4).flatMap((q) =>
            [
              bar([64, 64, 76], [78, 78, 150], 17, BLACK_STEEL),
              bar([78, 78, 150], [112, 112, 196], 12, BLACK_STEEL),
              bar([112, 112, 196], [146, 146, 208], 7, BRONZE),
              ball([150, 150, 208], 9, awake ? WHITE_HOT : DARK),
              ring([70, 70, 108], 18, 4, BRONZE),
            ].map((part) => turned(part, q, c, c)),
          )
        : []),
      ...(stage >= 13
        ? steps(4).flatMap((q) =>
            steps(3).flatMap((i) => {
              const x = c - 96 + i * 96;
              const seam = stage >= 14 ? fire(awake ? 1 : 0.35) : DARK;
              return [
                box([x - 38, 8, 40], [x + 38, 50, 74], STILL_IRON, 5),
                box([x - 34, 18, 72], [x + 34, 40, 86], STILL_IRON, 4),
                box([x - 26, 26, 84], [x + 26, 32, 89], seam, 1),
                box([x - 30, 48, 50], [x + 30, 53, 58], seam, 1),
              ].map((part) => turned(part, q, c, c));
            }),
          )
        : []),
      ...(stage >= 15
        ? [
            ring([c, c, 44], 88, 6, STILL_IRON),
            ...steps(16).flatMap((i) => {
              const a = (i * Math.PI) / 8;
              return [
                ...fang(around(90, a, 46), around(i % 2 ? 44 : 56, a + 0.12, 40), 7),
                ball(around(90, a, 51), 5, awake ? WHITE_HOT : DARK),
              ];
            }),
          ]
        : []),
    ],
    lamps: awake
      ? [
          { at: [c, c, 40], color: ORANGE, reach: 60 + maw * 1.5 },
          ...crown.map((i) => ({
            at: around(150, (i * Math.PI) / 6, 84),
            color: COLD,
            reach: 34,
          })),
        ]
      : [],
  };
}

// Conveyors

export const BELT_FRAMES = 16;
const BELT_PERIOD = 32;

/** Which sides feed a belt, as bits: 1 from the rear, 2 from the left, 4 from the right. */
export const BELT_SHAPES = [1, 2, 3, 4, 5, 6, 7];

function belt(shape: number, rotation: number, frame: number): Scene {
  const [rear, left, right] = [shape & 1, shape & 2, shape & 4].map(Boolean);
  const shift = (frame * BELT_PERIOD) / BELT_FRAMES;
  /** How far along the way of the items a place is, and how far off its middle. */
  const path = (x: number, y: number): [number, number] => {
    const [px, py] = [x - 32, y - 32];
    const outside = rear ? Math.abs(py) > 21 : px < Math.abs(py);
    if (outside && left && py < 0) return [py, px];
    if (outside && right && py > 0) return [-py, -px];
    return [px, py];
  };
  const chevrons: Material = {
    color: [38, 36, 38],
    shine: 0.15,
    grime: 0.35,
    pattern: (x, y) => {
      const [along, off] = path(x, y);
      const at = along + Math.abs(off) * 0.6 - shift;
      const inside = ((at % BELT_PERIOD) + BELT_PERIOD) % BELT_PERIOD;
      if (Math.abs(off) < 15 && inside < 5) return 3.4;
      return inside % 8 < 1.2 ? 0.55 : 1;
    },
  };
  const rail = (from: number, to: number, y: number): Part[] =>
    to <= from
      ? []
      : [
          box([from, y - 3, 0], [to, y + 3, 9], IRON, 1),
          box([from, y - 1.5, 8], [to, y + 1.5, 10.5], BRONZE, 0.8),
        ];
  const side = (y: number, open: boolean): Part[] =>
    open ? [...rail(0, 9, y), ...rail(55, 64, y)] : rail(0, 64, y);
  const parts = [
    box([-4, 5, -4], [68, 59, 3], chevrons, 0.1),
    ...side(6, !!left),
    ...side(58, !!right),
    // Mouths of the side feeders.
    ...(left ? [box([9, -4, -4], [55, 8, 3], chevrons, 0.1)] : []),
    ...(right ? [box([9, 56, -4], [55, 68, 3], chevrons, 0.1)] : []),
    // The closed end of a bend.
    ...(rear
      ? []
      : [
          turned(box([3, 3, 0], [61, 9, 9], IRON, 1), 3, 32, 32),
          turned(box([4, 4.5, 8], [60, 7.5, 10.5], BRONZE, 0.8), 3, 32, 32),
        ]),
  ];
  return { parts: parts.map((part) => turned(part, rotation, 32, 32)) };
}

function arrow(tip: readonly [number, number], quarter: number, z: number): Part[] {
  const [x, y] = tip;
  return [
    bar([x - 7, y - 6, z], [x, y, z], 2.4, BONE),
    bar([x - 7, y + 6, z], [x, y, z], 2.4, BONE),
  ].map((part) => turned(part, quarter, 32, 32));
}

const openings = (sides: readonly number[]): Part[] =>
  sides.map((q) => turned(box([40, 15, -2], [70, 49, 17], PIT, 4), q, 32, 32));

/** A closed box, so that items may cross it unseen. One way in, three ways out. */
function splitter(rotation: number): Scene {
  const parts = [
    box([0, 6, -2], [64, 58, 3], { ...DARK, color: [44, 42, 43] }, 0.1),
    box([6, 0, -2], [58, 64, 3], { ...DARK, color: [44, 42, 43] }, 0.1),
    without(box([3, 3, 0], [61, 61, 25], BRONZE, 4), ...openings([0, 1, 2, 3])),
    box([9, 9, 23], [55, 55, 28], IRON, 3),
    box([10, 29.5, 27], [48, 34.5, 30], BONE, 1),
    box([29.5, 16, 27], [34.5, 48, 30], BONE, 1),
    ...arrow([53, 32], 0, 29),
    ...arrow([53, 32], 1, 29),
    ...arrow([53, 32], 3, 29),
  ];
  return { parts: parts.map((part) => turned(part, rotation, 32, 32)) };
}

/** One way runs over the other. */
function junction(): Scene {
  return {
    parts: [
      box([0, 6, -2], [64, 58, 3], { ...DARK, color: [44, 42, 43] }, 0.1),
      box([6, 0, -2], [58, 64, 3], { ...DARK, color: [44, 42, 43] }, 0.1),
      without(box([3, 3, 0], [61, 61, 21], IRON, 4), ...openings([0, 1, 2, 3])),
      box([2, 17, 19], [62, 47, 27], BRONZE, 3),
      box([4, 23, 26], [60, 41, 29], DARK, 2),
      box([12, 30, 28], [52, 34, 31], BONE, 1),
      box([30, 6, 20], [34, 15, 23], BONE, 1),
      box([30, 49, 20], [34, 58, 23], BONE, 1),
    ],
  };
}

/** Marks where items go in, notched, and come out, pointed. Drawn over the machine. */
const port = (kind: 'in' | 'out' | 'fuel', rotation: number): Scene => {
  // A flame, always upright.
  if (kind === 'fuel')
    return {
      parts: [
        box([3, 3, 0], [21, 21, 2], DARK, 2),
        ball([12, 15, 4], 4.6, fire(0.9)),
        bar([12, 13, 5], [12.6, 6, 5], 2.4, fire(0.9)),
        ball([12, 16, 7], 2, WHITE_HOT),
      ],
    };
  const material = kind === 'in' ? { ...COPPER, color: [104, 168, 146] as Vec } : BONE;
  const parts = [
    box([3, 3, 0], [21, 21, 2], DARK, 2),
    bar([8, 7, 4], [16, 12, 4], 2.2, material),
    bar([8, 17, 4], [16, 12, 4], 2.2, material),
    ...(kind === 'out' ? [bar([8, 7, 4], [8, 17, 4], 2.2, material)] : []),
  ];
  return { parts: parts.map((part) => turned(part, rotation, 12, 12)) };
};

// Items. Each kind has its own shape, not only its own colour.

export const ITEM_SIZE = 24;

function lumps(material: Material, square: number): Part[] {
  const place = [
    [8, 9, 5, 6],
    [16, 8, 4.5, 5.5],
    [12, 16, 5, 6.5],
    [18, 16, 3.5, 4.5],
    [12, 11, 10, 5],
  ] as const;
  return place.map(([x, y, z, r], i): Part => {
    const lump = ball([x, y, z], r, material);
    return {
      ...lump,
      distance: (px, py, pz) => {
        const [dx, dy, dz] = [px - x, py - y, pz - z];
        const turnedX = dx * Math.cos(i) + dy * Math.sin(i);
        const turnedY = dy * Math.cos(i) - dx * Math.sin(i);
        const cube = Math.max(Math.abs(turnedX), Math.abs(turnedY), Math.abs(dz)) - r * 0.78;
        const sphere = Math.hypot(dx, dy, dz) - r;
        return (sphere * (1 - square) + cube * square) * 0.8;
      },
    };
  });
}

function plates(material: Material): Part[] {
  return [
    box([2, 7, 0], [20, 19, 4], material, 1.2),
    box([4, 5, 4.5], [22, 17, 8.5], material, 1.2),
    box([8, 8, 8], [18, 14, 9.5], { ...material, wear: 0, grime: 0.1 }, 0.6),
  ];
}

/** Upright splinters, unlike the round and square lumps of ore. */
function splinters(material: Material): Part[] {
  const place = [
    [12, 13, 5, 19],
    [6, 11, 3.6, 12],
    [18, 12, 3.8, 14],
    [9, 18, 3.4, 9],
    [16, 18.5, 3.2, 10],
  ] as const;
  return place.map(([x, y, radius, height]) =>
    splinter([x, y, 0], radius * 1.25, height, material),
  );
}

/** What comes out of the ground: the same on a conveyor as in its deposit. */
const ORES = {
  iron_ore: lumps({ color: [164, 169, 186], shine: 0.7, grime: 0.5, wear: 0.5 }, 0.8),
  copper_ore: lumps({ color: [82, 158, 128], shine: 0.3, grime: 0.7 }, 0.1),
  coal: lumps({ color: [30, 29, 33], shine: 1.4, grime: 0.3, wear: 0.6 }, 0.95),
  stone: lumps({ color: [186, 172, 144], shine: 0.05, grime: 0.6 }, 0.45),
  crystal: splinters(CRYSTAL),
  // Broken off in slabs, with frost on top.
  still_iron: [
    plank([3, 15, 4], [15, 6, 5], 9, 7, STILL_IRON),
    plank([9, 21, 3], [21, 13, 4], 8, 6, STILL_IRON),
    plank([6, 12, 9], [13, 7, 9.5], 5, 1.4, { ...SNOW, color: [176, 190, 204] }),
    ball([17, 17, 6], 2.4, SNOW),
  ],
};

/** What lies in the ground. The dead lie under numbered markers. */
export const DEPOSITS: Record<DepositResource, Part[]> = {
  ...ORES,
  soul_essence: [
    box([3, 8, 0], [21, 21, 3.5], { color: [96, 92, 86], shine: 0.05, grime: 0.8 }, 2),
    box([6, 6, 0], [18, 10, 15], { color: [150, 146, 136], shine: 0.1, grime: 0.6 }, 2),
    box([9, 9, 8], [15, 11, 12], BRASS, 0.5),
  ],
};

const ITEMS: Record<ItemId, Part[]> = {
  ...ORES,
  iron_plate: plates({ color: [168, 170, 176], shine: 0.7, grime: 0.25, wear: 0.4 }),
  copper_plate: plates({ color: [198, 122, 78], shine: 0.8, grime: 0.25, wear: 0.4 }),
  cog: [
    gear([12, 12, 0], 8, 6, { teeth: 8, spokes: 0, turn: 0.2, tooth: 3.4 }, BRASS),
    column([12, 12, 3], 3, 7.5, PIT),
  ],
  relay: [
    box([4, 5, 2], [20, 19, 6], { ...COPPER, color: [74, 142, 122] }, 1),
    box([6, 7, 5], [13, 17, 11], DARK, 1),
    column([16.5, 12, 5], 2.6, 12, BRASS),
    ...[6, 11, 16].flatMap((x) => [
      box([x, 1, 0], [x + 2.4, 5, 3], BONE, 0.4),
      box([x, 19, 0], [x + 2.4, 23, 3], BONE, 0.4),
    ]),
  ],
  steel: [
    ...[3, 17].map((y) =>
      box(
        [1, y, 0],
        [23, y + 4, 10],
        { color: [142, 162, 184], shine: 1, grime: 0.2, wear: 0.5 },
        1,
      ),
    ),
    box([1, 6, 2], [23, 18, 6], { color: [112, 130, 152], shine: 0.8, grime: 0.2 }, 0.8),
  ],
  // A splinter held between two forks of steel.
  resonator: [
    column([12, 13, 0], 9, 4, DARK),
    ring([12, 13, 4], 7.5, 1.6, BRASS),
    splinter([12, 13, 3], 5.5, 20, { ...CRYSTAL, glow: 0.3 }),
    ...[2.5, 18.5].map((x) =>
      box([x, 11, 0], [x + 3, 15, 15], { color: [142, 162, 184], shine: 1, wear: 0.5 }, 0.8),
    ),
  ],
  // A glass jar, sealed and labelled.
  soul_essence: [
    column([12, 13, 0], 8, 3, DARK),
    column([12, 13, 2], 7.4, 14, pale(0.5), { top: 6.4 }),
    column([12, 13, 13], 6, 17, BRASS, { top: 4.5 }),
    box([8, 18, 4], [16, 21.5, 10], BONE, 0.5),
  ],
  // A long steel cartridge with a slit of light.
  refined_essence: [
    box([1, 8, 0], [23, 17, 9], { ...IRON, color: [84, 86, 92] }, 3),
    box([5, 10.5, 7], [19, 14.5, 10.5], pale(1.2), 1),
    ...[1, 19].map((x) => box([x, 7, 0], [x + 4, 18, 10], BRASS, 1.5)),
  ],
  // Black, with a pale edge, and pointed unlike the beam of steel.
  soulsteel: [
    plank([2, 14, 3], [17, 4, 3], 7, 6, BLACK_STEEL),
    plank([7, 21, 3], [22, 11, 3], 7, 6, BLACK_STEEL),
    bar([4, 18, 10], [20, 7, 10], 1.6, pale(1)),
  ],
  // The same iron, no longer still: it burns from inside, and its edges curl.
  awakened_iron: [
    plank([4, 17, 4], [18, 5, 5], 10, 8, { ...STILL_IRON, color: [66, 62, 66] }),
    bar([5, 16, 11], [12, 12, 12], 2, fire(1.2)),
    bar([12, 12, 12], [18, 6, 12], 2, fire(1.2)),
    ball([12, 12, 12], 3.2, WHITE_HOT),
    bar([4, 18, 5], [2.5, 21, 9], 2, STILL_IRON),
    bar([18, 5, 6], [21, 3, 11], 2, STILL_IRON),
  ],
  // Something round and red in a cage.
  fettered_core: [
    ball([12, 13, 7], 7.4, blood(1.1)),
    ...[0, 1].map((i) => {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const [dx, dy] = [Math.cos(a) * 9.6, Math.sin(a) * 9.6];
      return plank([12 - dx, 13 - dy, 13], [12 + dx, 13 + dy, 13], 2.6, 2.4, BLACK_STEEL);
    }),
    ring([12, 13, 5], 9.2, 1.9, BLACK_STEEL),
    ball([12, 13, 14], 2.2, BRASS),
  ],
};

// Effects

/** A picture from a formula for the colour and alpha at each place, from -1 to 1. */
function effect(name: string, size: number, at: (x: number, y: number) => number[]): Sprite {
  const draw = () => {
    const pixels = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++)
        pixels.set(at(((x + 0.5) / size) * 2 - 1, ((y + 0.5) / size) * 2 - 1), (y * size + x) * 4);
    return { width: size, height: size, pixels };
  };
  return { name, scene: { parts: [] }, size, above: 0, draw };
}

const EFFECTS: Sprite[] = [
  ...steps(3).map((i) =>
    effect(`smoke-${i}`, 64, (x, y) => {
      const r = Math.hypot(x, y);
      const cloud = noise(x * 3 + 9, y * 3 + 9, i * 5) * 0.7 + noise(x * 7 + 9, y * 7 + 9, i) * 0.3;
      const shade = 98 + (cloud - (x + y) * 0.35) * 60;
      return [
        shade,
        shade * 0.97,
        shade * 0.95,
        255 * Math.max(1 - r * (0.75 + cloud * 0.7), 0) ** 0.8,
      ];
    }),
  ),
  // White, so that the game can give it any colour.
  effect('glow', 128, (x, y) => [255, 255, 255, 255 * Math.max(1 - Math.hypot(x, y), 0) ** 2]),
  effect('barge-shadow', 192, (x, y) => [
    8,
    8,
    12,
    190 * Math.min(Math.max(1.5 - Math.hypot(x * 1.15, y * 1.7) * 1.5, 0), 1),
  ]),
  effect('spark', 8, (x, y) => [255, 235, 200, 400 * Math.max(1 - Math.hypot(x, y), 0)]),
];

/** A bolt, crossed out: a machine that needs power and gets none. */
const NO_POWER: Part[] = [
  column([24, 24, 0], 21, 6, DARK),
  ring([24, 24, 6], 20, 2, BONE),
  plank([28, 9, 8], [18, 26, 8], 2.6, 1.5, BRASS),
  plank([18, 24, 8], [30, 24, 8], 2.6, 1.5, BRASS),
  plank([30, 22, 8], [20, 39, 8], 2.6, 1.5, BRASS),
  plank([10, 10, 12], [38, 38, 12], 2.6, 1.5, BONE),
];

/** An empty cartridge, crossed out: a Demon Engine with nothing to eat. */
const STARVING: Part[] = [
  column([24, 24, 0], 21, 6, DARK),
  ring([24, 24, 6], 20, 2, BONE),
  box([9, 17, 6], [39, 31, 10], BRASS, 3),
  box([14, 20, 9], [34, 28, 12], PIT, 1),
  plank([10, 38, 14], [38, 10, 14], 2.6, 1.5, BONE),
];

/** A star of ice, crossed out like the others: a machine that the cold has stopped. */
const FROZEN: Part[] = [
  column([24, 24, 0], 21, 6, DARK),
  ring([24, 24, 6], 20, 2, BONE),
  ...steps(3).flatMap((i): Part[] => {
    const a = (i * Math.PI) / 3 + Math.PI / 2;
    const at = (r: number, d = 0): Vec => [24 + Math.cos(a + d) * r, 24 + Math.sin(a + d) * r, 8];
    return [
      bar(at(14), at(-14), 1.7, cold(1)),
      ...[1, -1].flatMap((end) =>
        [0.45, -0.45].map((d) => bar(at(8 * end), at(13 * end, d), 1.3, cold(1))),
      ),
    ];
  }),
];

/** Everything there is to draw, except the ground. */
export function allSprites(): Sprite[] {
  const of = (name: string, size: number, above: number, scene: Scene): Sprite => ({
    name,
    scene,
    size,
    above,
  });
  const moving = (
    name: string,
    tiles: number,
    above: number,
    frames: number,
    build: (phase: number, working: boolean) => Scene,
  ) => [
    of(`${name}-still`, tiles * T, above, build(0, false)),
    ...steps(frames).map((i) => of(`${name}-${i}`, tiles * T, above, build(i / frames, true))),
  ];
  return [
    ...moving('extractor', 2, 12, 12, extractor),
    ...moving('furnace', 2, 14, 6, furnace),
    ...moving('assembler', 3, 20, 16, assembler),
    ...moving('arc_furnace', 3, 28, 6, arcFurnace),
    ...moving('deep_extractor', 3, 56, 12, deepExtractor),
    ...moving('generator', 2, 22, 6, generator),
    of('soul_forge-still', 3 * T, 24, soulForge(0, null)),
    ...POWER_KINDS.flatMap((kind) =>
      steps(8).map((i) => of(`soul_forge-${kind}-${i}`, 3 * T, 24, soulForge(i / 8, kind))),
    ),
    ...moving('infernal_generator', 3, 24, 6, infernalGenerator),
    ...moving('maw', 5, 8, 12, maw),
    ...moving('demon_forge', 6, 48, 8, demonForge),
    ...moving('ward', 2, 8, 8, ward),
    ...steps(5).map((level) => of(`storage-${level}`, 2 * T, 16, storage(level))),
    of('power_pole', T, 24, powerPole()),
    of('infernal_pole', T, 28, infernalPole()),
    of('core', 4 * T, 32, core()),
    of('barge_pad', 4 * T, 8, bargePad()),
    of('barge', 4 * T, 16, barge()),
    ...moving('heater', 2, 32, 6, heater),
    of('dead_engine', 8 * T, 64, deadEngine()),
    ...steps(ENGINE_STAGES.length + 1).flatMap((stage) => [
      of(`engine-${stage}`, 8 * T, 64, engine(stage, false)),
      of(`engine-${stage}-awake`, 8 * T, 64, engine(stage, true)),
    ]),
    ...BELT_SHAPES.flatMap((shape) =>
      steps(4).flatMap((rotation) =>
        steps(BELT_FRAMES).map((frame) =>
          of(`belt-${shape}-${rotation}-${frame}`, T, 0, belt(shape, rotation, frame)),
        ),
      ),
    ),
    ...steps(4).map((rotation) => of(`splitter-${rotation}`, T, 14, splitter(rotation))),
    of('junction', T, 14, junction()),
    of('no-power', 48, 4, { parts: NO_POWER }),
    of('starving', 48, 4, { parts: STARVING }),
    of('cold', 48, 4, { parts: FROZEN }),
    ...EFFECTS,
    ...steps(4).flatMap((rotation) => [
      of(`port-in-${rotation}`, 24, 0, port('in', rotation)),
      of(`port-out-${rotation}`, 24, 0, port('out', rotation)),
      of(`port-fuel-${rotation}`, 24, 0, port('fuel', rotation)),
    ]),
    ...(Object.keys(ITEMS) as ItemId[]).map((item) =>
      of(`item-${item}`, ITEM_SIZE, 4, { parts: ITEMS[item] }),
    ),
  ];
}
