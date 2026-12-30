import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ENGINE_STAGES } from '../../src/data/engine.ts';
import { fromCache } from './png.ts';
import { box, noise, render, type Material, type Part, type Picture } from './solid.ts';

// Buildings painted by ChatGPT Astra. A pack has one to three pictures of each. Everything between
// them is made here: fires flicker between the dark and the lit picture, wheels and drills turn.
// `npm run art:painted` puts the pictures into `SOURCES`, and `npm run art` makes the frames.

const T = 64;
export const SOURCES = 'tools/art/painted';
/** The packs measure in thousandths of a picture, whatever its size: 1024 across. */
export const UNITS = 1024;

export interface Painting {
  /** Width in the game, in pixels. The height follows. */
  width: number;
  /** Kept so many times larger than in the game, where something turns. */
  detail: 1 | 2;
  /** The part of the picture with something on it: x, y, width and height, in units. */
  bounds: readonly [x: number, y: number, width: number, height: number];
  /** Where the states are in a pack. */
  files: Readonly<Record<string, string>>;
}

const painting = (
  width: number,
  detail: 1 | 2,
  bounds: Painting['bounds'],
  folder: string,
  files: Readonly<Record<string, string>>,
): Painting => ({
  width,
  detail,
  bounds,
  files: Object.fromEntries(
    Object.entries(files).map(([state, name]) => [state, join('sprites', folder, `${name}.png`)]),
  ),
});

/**
 * Conveyors, splitters and junctions are not among them, because the pack has no bends and merges, and
 * its splitter cannot be read at the size of a tile. tools/art/paintedBelts.ts makes them from parts.
 */
export const PAINTINGS = {
  extractor: painting(2 * T, 2, [57, 29, 921, 942], 'production', { base: 'extractor' }),
  deep_extractor: painting(3 * T, 2, [75, 28, 874, 962], 'production', { base: 'deep_extractor' }),
  furnace: painting(2 * T, 2, [78, 12, 871, 923], 'production', {
    base: 'furnace',
    lit: 'furnace_lit',
  }),
  assembler: painting(3 * T, 2, [38, 29, 949, 968], 'production', { base: 'assembler' }),
  research_lab: painting(3 * T, 2, [0, 0, 1024, 1024], '', { base: 'lab', lit: 'lab_lit' }),
  arc_furnace: painting(3 * T, 2, [61, 14, 902, 991], 'production', {
    base: 'arc_furnace',
    lit: 'arc_furnace_lit',
  }),
  soul_forge: painting(3 * T, 2, [64, 27, 896, 961], 'production', {
    base: 'soul_forge',
    normal: 'soul_forge_lit_green',
    infernal: 'soul_forge_lit_red',
  }),
  generator: painting(2 * T, 2, [52, 18, 920, 984], 'power_and_heat', {
    base: 'generator',
    lit: 'generator_lit',
  }),
  infernal_generator: painting(3 * T, 2, [59, 14, 906, 990], 'power_and_heat', {
    base: 'infernal_generator',
    lit: 'infernal_generator_lit',
  }),
  heater: painting(2 * T, 2, [132, 40, 761, 945], 'power_and_heat', {
    base: 'heater',
    lit: 'heater_lit',
  }),
  // These two and the barge are narrower than their tiles, so there is empty room at both sides.
  power_pole: painting(T, 2, [182, 28, 660, 968], 'power_and_heat', { base: 'power_pole' }),
  infernal_pole: painting(T, 2, [184, 22, 652, 966], 'power_and_heat', {
    base: 'infernal_pole_lit',
  }),
  storage: painting(2 * T, 2, [53, 24, 919, 955], 'logistics', { base: 'storage' }),
  // The way that runs from west to east on the junction of the pack, for the conveyors.
  tread: painting(T, 2, [100, 460, 160, 124], 'logistics', { base: 'junction' }),
  barge_pad: painting(4 * T, 1, [39, 17, 946, 972], 'logistics', { base: 'barge_pad_lit' }),
  barge: painting(4 * T, 1, [-88, -127, 1200, 1275], 'central', { base: 'barge_lit' }),
  core: painting(4 * T, 1, [52, 13, 918, 964], 'central', { base: 'core' }),
  ward: painting(2 * T, 2, [41, 19, 942, 987], 'demon_engines_and_protection', {
    base: 'ward',
    lit: 'ward_lit',
  }),
  maw: painting(5 * T, 1, [44, 23, 936, 968], 'demon_engines_and_protection', {
    base: 'maw',
    lit: 'maw_lit',
  }),
  demon_forge: painting(6 * T, 1, [68, 19, 889, 972], 'demon_engines_and_protection', {
    base: 'demon_forge',
    lit: 'demon_forge_lit',
  }),
  // Lower than it is wide, so there is empty room above it.
  gate: painting(6 * T, 1, [0, -21, 1024, 1024], 'central', { base: 'gate', lit: 'gate_lit' }),
  engine: painting(8 * T, 1, [14, 7, 997, 1000], 'central', { base: 'engine', lit: 'engine_lit' }),
  dead_engine: painting(8 * T, 1, [16, 7, 993, 1003], 'central', { base: 'dead_engine' }),
} as const satisfies Record<string, Painting>;

type Name = keyof typeof PAINTINGS;

export const sourceFile = (name: string, state: string) => `${SOURCES}/${name}-${state}.png`;
export const heightOf = ({ width, bounds }: Painting) =>
  Math.round((width * bounds[3]) / bounds[2]);

export type Colour = readonly [red: number, green: number, blue: number, alpha: number];
/** The colour of a picture at a place in units. */
export type Look = (x: number, y: number) => Colour;

const loaded = new Map<string, Picture>();
export function look(name: Name, state: string): Look {
  const { bounds }: Painting = PAINTINGS[name];
  const file = sourceFile(name, state);
  const picture = loaded.get(file) ?? fromCache(readFileSync(file));
  loaded.set(file, picture);
  const { pixels } = picture;
  const perUnit = picture.width / bounds[2];
  return (x, y) => {
    const [u, v] = [(x - bounds[0]) * perUnit - 0.5, (y - bounds[1]) * perUnit - 0.5];
    const [left, top] = [Math.floor(u), Math.floor(v)];
    const sum = [0, 0, 0, 0] as [number, number, number, number];
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      const [px, py] = [left + dx, top + dy];
      if (px < 0 || py < 0 || px >= picture.width || py >= picture.height) continue;
      const i = (py * picture.width + px) * 4;
      const share = (dx ? u - left : 1 - u + left) * (dy ? v - top : 1 - v + top);
      const alpha = (pixels[i + 3] ?? 0) * share;
      sum[3] += alpha;
      for (const c of [0, 1, 2] as const) sum[c] += (pixels[i + c] ?? 0) * alpha;
    }
    const alpha = sum[3];
    return alpha ? [sum[0] / alpha, sum[1] / alpha, sum[2] / alpha, alpha] : [0, 0, 0, 0];
  };
}

/** Draws at the size of the game, from four looks at each pixel. */
function draw(name: Name, at: Look): Picture {
  const { width, bounds }: Painting = PAINTINGS[name];
  const height = heightOf(PAINTINGS[name]);
  const unit = bounds[2] / width;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0, 0] as [number, number, number, number];
      for (const [dx, dy] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
      ] as const) {
        const colour = at(bounds[0] + (x + dx) * unit, bounds[1] + (y + dy) * unit);
        sum[3] += colour[3];
        for (const c of [0, 1, 2] as const) sum[c] += colour[c] * colour[3];
      }
      const alpha = sum[3];
      if (alpha)
        pixels.set(
          [sum[0] / alpha, sum[1] / alpha, sum[2] / alpha, alpha / 4],
          (y * width + x) * 4,
        );
    }
  return { width, height, pixels };
}

const TURN = 2 * Math.PI;
const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
/** From 0 at `from` to 1 at `to`, without corners. */
const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const mix = (a: Colour, b: Colour, share: number): Colour => {
  // Outlines never change with the fire.
  const s = share * (b[3] / 255);
  return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, a[3]];
};
/** Like `mix`, but what is only half alight glows red, not olive. */
const kindle = (a: Colour, b: Colour, share: number): Colour => {
  const s = share * (b[3] / 255);
  return [
    a[0] + (b[0] - a[0]) * s,
    a[1] + (b[1] - a[1]) * s ** 1.6,
    a[2] + (b[2] - a[2]) * s ** 2.2,
    a[3],
  ];
};
const add = (a: Colour, light: readonly number[], strength: number): Colour => [
  Math.min(a[0] + (light[0] ?? 0) * strength, 255),
  Math.min(a[1] + (light[1] ?? 0) * strength, 255),
  Math.min(a[2] + (light[2] ?? 0) * strength, 255),
  a[3],
];

/** Between the dark and the lit picture. Fire flickers in every place by itself, and repeats. */
const burning =
  (dark: Look, lit: Look, phase: number, low: number, grain = 45): Look =>
  (x, y) => {
    const [dx, dy] = [Math.cos(phase * TURN) * 0.9, Math.sin(phase * TURN) * 0.9];
    const flame = smooth(0.25, 0.75, noise(x / grain + 40 + dx, y / grain + 40 + dy, 3));
    return kindle(dark(x, y), lit(x, y), low + (1 - low) * flame);
  };

/** Between the two pictures, everywhere alike, like a slow breath. */
const breathing =
  (dark: Look, lit: Look, phase: number, low: number): Look =>
  (x, y) =>
    mix(dark(x, y), lit(x, y), low + (1 - low) * (0.5 + 0.5 * Math.cos(phase * TURN)));

interface Wheel {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** How far it turns until it looks the same again. */
  period: number;
  /** Places that lie in front of the wheel. Their angle is looked up one period further. */
  hidden?: (x: number, y: number) => boolean;
}

const turning =
  (under: Look, { x: cx, y: cy, rx, ry, period, hidden }: Wheel, phase: number): Look =>
  (x, y) => {
    const [u, v] = [(x - cx) / rx, (y - cy) / ry];
    const r = Math.hypot(u, v);
    if (r >= 1 || hidden?.(x, y)) return under(x, y);
    const place = (angle: number) =>
      [cx + Math.cos(angle) * r * rx, cy + Math.sin(angle) * r * ry] as const;
    const turned = (part: number) => {
      const angle = Math.atan2(v, u) - part * period;
      const from =
        [0, 1, -1, 2].map((i) => place(angle + i * period)).find((at) => !hidden?.(...at)) ??
        ([x, y] as const);
      return under(...from);
    };
    // Painted teeth and blades are not all alike, so the end of a round fades into its start.
    const colour = mix(turned(phase), turned(phase - 1), smooth(0.4, 1, phase));
    return mix(under(x, y), colour, 1 - smooth(0.965, 1, r));
  };

/** The threads of a drill: how high each one starts on the axis, and how wide the drill is there. */
interface Drill {
  x: number;
  threads: readonly (readonly [y: number, halfWidth: number])[];
}

/** Moves the threads down by one, as when a screw turns. */
const drilling =
  (under: Look, drills: readonly Drill[], phase: number): Look =>
  (x, y) => {
    for (const { x: cx, threads } of drills) {
      const i = threads.findIndex(([top], k) => y >= top && y < (threads[k + 1]?.[0] ?? top));
      const [here, next] = [threads[i], threads[i + 1]];
      if (!here || !next) continue;
      const along = i + (y - here[0]) / (next[0] - here[0]);
      const spot = (t: number) => {
        const at = Math.min(Math.max(t, 0), threads.length - 1.001);
        const [a, b] = [threads[Math.floor(at)] ?? here, threads[Math.floor(at) + 1] ?? next];
        const share = at - Math.floor(at);
        return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share] as const;
      };
      const side = (x - cx) / spot(along)[1];
      if (Math.abs(side) >= 1) continue;
      const from = (t: number) => {
        const [sy, half] = spot(t);
        return under(cx + side * half, sy);
      };
      const turned = mix(from(along - phase + 1), from(along - phase), smooth(0, 1, 1 - phase));
      // Still at both ends, where the drill is held and where it is in the ground.
      const free = smooth(0, 0.35, along) * smooth(0, 0.3, threads.length - 1 - along);
      return mix(under(x, y), turned, free * (1 - smooth(0.86, 1, Math.abs(side))));
    }
    return under(x, y);
  };

/** Pulls what lies on a ring towards its middle and back, like jaws. */
const chewing =
  (under: Look, cx: number, cy: number, from: number, to: number, pull: number): Look =>
  (x, y) => {
    const r = Math.hypot(x - cx, y - cy);
    if (r <= from || r >= to) return under(x, y);
    const near = Math.sin(((r - from) / (to - from)) * Math.PI) ** 2;
    const further = (r + pull * near) / r;
    return under(cx + (x - cx) * further, cy + (y - cy) * further);
  };

// The Engine

const HEART = { x: 512, y: 490 };
const FIRE = [255, 120, 30];
const COLD = [70, 160, 255];
const PALE = [200, 225, 185];

/**
 * How the Engine looks at a stage. The heart burns further out with each of the first ones, which also
 * light three of the twelve channels around it each, as in docs/ART_DIRECTION.md. Later ones add cold
 * blue, then pale lights, then fire in the towers and the gates.
 */
function engine(stage: number, awake: boolean): Look {
  const [dark, lit] = [look('engine', 'base'), look('engine', 'lit')];
  const heat = awake ? 1 : 0.32;
  const reach = stage < 5 ? 60 + stage * 45 : 900;
  const lamps: { x: number; y: number; radius: number; light: readonly number[] }[] = [];
  const around = (count: number, r: number, turn: number, radius: number, light: number[]) => {
    for (let i = 0; i < count; i++) {
      const a = ((i + turn) / count) * TURN - TURN / 4;
      lamps.push({ x: HEART.x + Math.cos(a) * r, y: HEART.y + Math.sin(a) * r, radius, light });
    }
  };
  if (stage === 5) around(6, 212, 0, 38, COLD);
  if (stage >= 6) around(12, 212, 0, 38, COLD);
  if (stage >= 7) around(12, 288, 0.5, 20, PALE);
  // The wheels that hold the chains.
  if (stage >= 10)
    for (const x of [341, 683])
      for (const y of [317, 667]) lamps.push({ x, y, radius: 48, light: PALE });
  // The four towers.
  if (stage >= 12)
    for (const x of [161, 864])
      for (const y of [120, 780]) lamps.push({ x, y, radius: 60, light: FIRE });
  // The windows of the walls.
  const windows = [160, 288, 343, 685, 738, 866].map((x) => [x, 930] as const);
  // The gates: north, south, west and east.
  const gates = [
    [462, 125, 562, 215],
    [462, 795, 562, 985],
    [128, 455, 228, 545],
    [796, 455, 896, 545],
  ] as const;
  return (x, y) => {
    const [dx, dy] = [x - HEART.x, y - HEART.y];
    const r = Math.hypot(dx, dy);
    let colour = dark(x, y);
    // Light lies on the iron, so it is weaker in the gaps.
    const onIron = Math.min((colour[0] + colour[1] + colour[2]) / 260, 1) * 0.9;
    if (r < 200) {
      const burns = (1 - smooth(reach * 0.25, reach, r)) * (awake ? 1 : 0);
      colour = kindle(colour, lit(x, y), burns);
    } else if (r < 300) {
      const sector = Math.floor(((Math.atan2(dy, dx) / TURN + 1.25) % 1) * 12);
      // Three more with each stage, far apart, so that it always looks even.
      const order = Math.floor(sector / 4) + (sector % 4) * 3;
      if (order < stage * 3) colour = kindle(colour, lit(x, y), heat);
    }
    if (stage >= 8)
      colour = add(colour, PALE, Math.max(1 - Math.abs(r - 306) / 9, 0) * heat * onIron);
    if (stage >= 9 && r > 150 && r < 205) {
      const blade = Math.abs((((((Math.atan2(dy, dx) / TURN) * 24 + 24) % 1) + 1) % 1) - 0.5) * 2;
      colour = add(colour, PALE, smooth(0.6, 1, blade) * heat * 0.9);
    }
    // The teeth.
    if (stage >= 11 && r > 118 && r < 200 && lit(x, y)[0] < 170)
      colour = add(colour, [colour[0] * 0.9, colour[1] * 1.2, colour[2] * 1.3], 1);
    if (stage >= 13)
      for (const [x0, y0, x1, y1] of gates)
        if (x > x0 && x < x1 && y > y0 && y < y1) {
          const bar = 0.4 + 0.6 * Math.abs(Math.sin(((y - y0) / 14) * Math.PI));
          const edge = Math.min(x - x0, x1 - x, y - y0, y1 - y, 14) / 14;
          const light = stage >= 14 ? FIRE : COLD;
          colour = add(colour, light, bar * edge * heat * (stage >= 14 ? 0.8 : 0.3));
        }
    for (const lamp of lamps) {
      const far = Math.hypot(x - lamp.x, y - lamp.y) / lamp.radius;
      if (far < 1) colour = add(colour, lamp.light, (1 - far) ** 1.4 * heat * 1.2);
    }
    if (stage >= 15)
      for (const [wx, wy] of windows) {
        const far = Math.hypot((x - wx) / 15, (y - wy) / 38);
        if (far < 1) colour = add(colour, FIRE, (1 - far) ** 0.6 * heat);
      }
    return colour;
  };
}

// Moving parts, in units

const GENERATOR: Wheel = { x: 512, y: 500, rx: 322, ry: 300, period: TURN / 8 };
const COGS: readonly Wheel[] = [
  { x: 261, y: 331, rx: 146, ry: 136, period: TURN / 3, hidden: (x, y) => x < 143 || y > 435 },
  {
    x: 207,
    y: 596,
    rx: 178,
    ry: 172,
    period: -TURN / 3,
    hidden: (x, y) => x < 143 || y > 760,
  },
];
const SCREWS: readonly Drill[] = [
  {
    x: 262,
    threads: [
      [555, 70],
      [598, 62],
      [636, 48],
      [668, 34],
      [695, 24],
    ],
  },
  {
    x: 507,
    threads: [
      [600, 102],
      [655, 90],
      [708, 72],
      [758, 55],
      [806, 36],
    ],
  },
  {
    x: 762,
    threads: [
      [555, 70],
      [598, 62],
      [636, 48],
      [668, 34],
      [695, 24],
    ],
  },
];
const GREAT_SCREW: readonly Drill[] = [
  {
    x: 512,
    threads: [
      [465, 175],
      [560, 165],
      [655, 145],
      [745, 110],
      [820, 75],
    ],
  },
];

const WOOD: Material = { color: [150, 98, 52], shine: 0.1, grime: 0.6, wear: 0.6 };
const STRAP: Material = { color: [40, 38, 41], shine: 0.7, grime: 0.75, wear: 0.75 };

/** Crates in the opening of a storage: more of them the fuller it is. In pixels. */
function crates(level: number): Picture {
  const above = heightOf(PAINTINGS.storage) - PAINTINGS.storage.width;
  // Two more on the ground each time, and then a pile on top of them.
  const places = [
    ...[25, 51, 77].flatMap((x) => [31, 56].map((y) => [x, y, 0] as const)),
    ...[38, 64].map((x) => [x, 46, 14] as const),
  ].slice(0, level * 2);
  const parts = places.flatMap(([x, y, z]): Part[] => [
    box([x, y, z], [x + 25, y + 24, z + 13], WOOD, 2),
    box([x + 9.5, y - 0.5, z], [x + 15.5, y + 24.5, z + 14], STRAP, 1),
  ]);
  return render({ parts }, PAINTINGS.storage.width, PAINTINGS.storage.width, above);
}

function storage(level: number): Picture {
  const picture = draw('storage', look('storage', 'base'));
  if (level === 0) return picture;
  const { pixels } = crates(level);
  // Only within the bronze frame.
  for (let y = 26; y < 86; y++)
    for (let x = 23; x < 104; x++) {
      const i = (y * picture.width + x) * 4;
      const share = (pixels[i + 3] ?? 0) / 255;
      for (const c of [0, 1, 2])
        picture.pixels[i + c] =
          (picture.pixels[i + c] ?? 0) * (1 - share) + (pixels[i + c] ?? 0) * share;
    }
  return picture;
}

export interface PaintedSprite {
  /** Tells where it stands on its tiles: this much is above them. */
  above: number;
  size: number;
  draw: () => Picture;
}

/** All frames that are painted, by the names that src/game/look.ts asks for. */
export function paintedSprites(): Map<string, PaintedSprite> {
  const sprites = new Map<string, PaintedSprite>();
  const put = (name: Name, frame: string, at: () => Look, picture = () => draw(name, at())) => {
    if (!Object.keys(PAINTINGS[name].files).every((state) => existsSync(sourceFile(name, state))))
      return;
    const size = PAINTINGS[name].width;
    sprites.set(frame, {
      size,
      above: heightOf(PAINTINGS[name]) - size,
      draw: picture,
    });
  };
  const moving = (name: Name, count: number, at: (phase: number) => Look) => {
    put(name, `${name}-still`, () => look(name, 'base'));
    for (let i = 0; i < count; i++) put(name, `${name}-${i}`, () => at(i / count));
  };
  const both = (name: Name) => [look(name, 'base'), look(name, 'lit')] as const;

  moving('extractor', 12, (phase) => drilling(look('extractor', 'base'), SCREWS, phase));
  moving('deep_extractor', 12, (phase) =>
    drilling(look('deep_extractor', 'base'), GREAT_SCREW, phase),
  );
  moving('assembler', 16, (phase) =>
    COGS.reduce((under, cog) => turning(under, cog, phase), look('assembler', 'base')),
  );
  moving('furnace', 6, (phase) => burning(...both('furnace'), phase, 0.55));
  moving('arc_furnace', 6, (phase) => burning(...both('arc_furnace'), phase, 0.6, 70));
  moving('heater', 6, (phase) => burning(...both('heater'), phase, 0.5));
  moving('generator', 6, (phase) => {
    const [dark, lit] = both('generator');
    return burning(turning(dark, GENERATOR, phase), turning(lit, GENERATOR, phase), phase, 0.7);
  });
  moving('infernal_generator', 6, (phase) =>
    burning(...both('infernal_generator'), phase, 0.5, 90),
  );
  moving('research_lab', 8, (phase) => breathing(...both('research_lab'), phase, 0.6));
  moving('gate', 8, (phase) => breathing(...both('gate'), phase, 0.6));
  moving('ward', 8, (phase) => breathing(...both('ward'), phase, 0.6));
  moving('maw', 12, (phase) => {
    const pull = 26 * (0.5 - 0.5 * Math.cos(phase * TURN));
    const [dark, lit] = both('maw');
    const jaws = (under: Look) => chewing(under, 512, 490, 40, 330, pull);
    return breathing(jaws(dark), jaws(lit), phase, 0.7);
  });
  moving('demon_forge', 8, (phase) => {
    const [dark, lit] = both('demon_forge');
    return breathing(dark, lit, phase, 0.6);
  });
  put('soul_forge', 'soul_forge-still', () => look('soul_forge', 'base'));
  for (const kind of ['normal', 'infernal'])
    for (let i = 0; i < 8; i++)
      put('soul_forge', `soul_forge-${kind}-${i}`, () =>
        breathing(look('soul_forge', 'base'), look('soul_forge', kind), i / 8, 0.45),
      );
  for (const name of [
    'core',
    'barge_pad',
    'barge',
    'dead_engine',
    'power_pole',
    'infernal_pole',
  ] as const)
    put(name, name, () => look(name, 'base'));
  for (let level = 0; level < 5; level++)
    put(
      'storage',
      `storage-${level}`,
      () => look('storage', 'base'),
      () => storage(level),
    );
  for (let stage = 0; stage <= ENGINE_STAGES.length; stage++) {
    put('engine', `engine-${stage}`, () => engine(stage, false));
    put('engine', `engine-${stage}-awake`, () => engine(stage, true));
  }
  return sprites;
}
