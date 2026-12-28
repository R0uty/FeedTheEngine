// A small renderer for solid shapes. It looks straight down, but shifts everything upwards by its
// height, so that walls show. Shapes are signed distance functions: how far a point is from the
// surface, negative inside. One unit is one pixel; x grows east, y south and z up.

export type Vec = readonly [number, number, number];
export type Distance = (x: number, y: number, z: number) => number;

export interface Material {
  /** 0 to 255, as on the screen. */
  color: Vec;
  /** How strongly it mirrors the light, from 0 to 1. */
  shine?: number;
  /** How much its brightness varies: dirt and wear, from 0 to 1. */
  grime?: number;
  /** Bare metal showing at the edges, from 0 to 1. */
  wear?: number;
  /** Its own light, whatever falls on it. */
  glow?: number;
  /** Changes the brightness from place to place, for example for seams. 1 leaves it alone. */
  pattern?: Distance;
}

export interface Part {
  distance: Distance;
  material: Material;
  /** The box that holds it: x, y, z from and to. */
  bounds: readonly [number, number, number, number, number, number];
}

export interface Lamp {
  at: Vec;
  color: Vec;
  reach: number;
}

export interface Scene {
  parts: Part[];
  lamps?: Lamp[];
}

export interface Picture {
  width: number;
  height: number;
  /** Red, green, blue and alpha, 0 to 255. */
  pixels: Uint8ClampedArray;
}

/** How far up the picture one unit of height moves things. */
export const TILT = 0.55;
const SAMPLES = 2;
const LIGHT = unit([-0.62, -0.5, 0.95]);
const SUN = 0.7;
const SKY = 0.4;

function unit([x, y, z]: Vec): Vec {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

// Shapes

const clampZero = (value: number) => (value > 0 ? value : 0);

export function box([x0, y0, z0]: Vec, [x1, y1, z1]: Vec, material: Material, round = 1.5): Part {
  const [cx, cy, cz] = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  const [hx, hy, hz] = [(x1 - x0) / 2 - round, (y1 - y0) / 2 - round, (z1 - z0) / 2 - round];
  return {
    material,
    bounds: [x0, y0, z0, x1, y1, z1],
    distance: (x, y, z) => {
      const [dx, dy, dz] = [Math.abs(x - cx) - hx, Math.abs(y - cy) - hy, Math.abs(z - cz) - hz];
      return (
        Math.sqrt(clampZero(dx) ** 2 + clampZero(dy) ** 2 + clampZero(dz) ** 2) +
        Math.min(Math.max(dx, dy, dz), 0) -
        round
      );
    },
  };
}

/** An upright splinter with four flat faces and a point. */
export function splinter([cx, cy, z0]: Vec, radius: number, z1: number, material: Material): Part {
  // Straight for a while, then to a point.
  const shoulder = z0 + (z1 - z0) * 0.55;
  return {
    material,
    bounds: [cx - radius, cy - radius, z0, cx + radius, cy + radius, z1],
    distance: (x, y, z) => {
      const reach = z < shoulder ? radius : (radius * (z1 - z)) / (z1 - shoulder);
      const side = (Math.abs(x - cx) + Math.abs(y - cy) - reach) * 0.62;
      return Math.max(side, z0 - z, z - z1);
    },
  };
}

/** An upright cylinder or, with a different radius at the top, a cone. */
export function column(
  [cx, cy, z0]: Vec,
  radius: number,
  z1: number,
  material: Material,
  { top = radius, round = 1.5, hole = 0 } = {},
): Part {
  const widest = Math.max(radius, top);
  const slope = (top - radius) / (z1 - z0);
  const steepness = 1 / Math.hypot(1, slope);
  const middle = (z0 + z1) / 2;
  const half = (z1 - z0) / 2 - round;
  return {
    material,
    bounds: [cx - widest, cy - widest, z0, cx + widest, cy + widest, z1],
    distance: (x, y, z) => {
      const r = Math.hypot(x - cx, y - cy);
      const outer = (r - (radius + slope * (z - z0)) + round) * steepness;
      const side = hole > 0 ? Math.max(outer, hole + round - r) : outer;
      const up = Math.abs(z - middle) - half;
      return Math.hypot(clampZero(side), clampZero(up)) + Math.min(Math.max(side, up), 0) - round;
    },
  };
}

/** A round bar between two points: pipes, rods and electrodes. */
export function bar(a: Vec, b: Vec, radius: number, material: Material): Part {
  const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const square = bx * bx + by * by + bz * bz;
  return {
    material,
    bounds: [
      Math.min(a[0], b[0]) - radius,
      Math.min(a[1], b[1]) - radius,
      Math.min(a[2], b[2]) - radius,
      Math.max(a[0], b[0]) + radius,
      Math.max(a[1], b[1]) + radius,
      Math.max(a[2], b[2]) + radius,
    ],
    distance: (x, y, z) => {
      const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
      const t = Math.min(Math.max((px * bx + py * by + pz * bz) / square, 0), 1);
      return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - radius;
    },
  };
}

/** A flat beam between two points, `wide` to each side and `thick` up and down. */
export function plank(a: Vec, b: Vec, wide: number, thick: number, material: Material): Part {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const flat = Math.hypot(dx, dy);
  const long = Math.hypot(flat, dz);
  // Its own axes: along, across and up.
  const u: Vec = [dx / long, dy / long, dz / long];
  const v: Vec = [-dy / flat, dx / flat, 0];
  const w: Vec = [-u[2] * v[1], u[2] * v[0], u[0] * v[1] - u[1] * v[0]];
  const middle: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const inner = box([-long / 2, -wide, -thick], [long / 2, wide, thick], material);
  const reach = wide + thick;
  return {
    material,
    bounds: [
      Math.min(a[0], b[0]) - reach,
      Math.min(a[1], b[1]) - reach,
      Math.min(a[2], b[2]) - reach,
      Math.max(a[0], b[0]) + reach,
      Math.max(a[1], b[1]) + reach,
      Math.max(a[2], b[2]) + reach,
    ],
    distance: (x, y, z) => {
      const [px, py, pz] = [x - middle[0], y - middle[1], z - middle[2]];
      return inner.distance(
        px * u[0] + py * u[1] + pz * u[2],
        px * v[0] + py * v[1],
        px * w[0] + py * w[1] + pz * w[2],
      );
    },
  };
}

export function ball([cx, cy, cz]: Vec, radius: number, material: Material): Part {
  return {
    material,
    bounds: [cx - radius, cy - radius, cz - radius, cx + radius, cy + radius, cz + radius],
    distance: (x, y, z) => Math.hypot(x - cx, y - cy, z - cz) - radius,
  };
}

/** A lying ring. */
export function ring([cx, cy, cz]: Vec, radius: number, thick: number, material: Material): Part {
  const wide = radius + thick;
  return {
    material,
    bounds: [cx - wide, cy - wide, cz - thick, cx + wide, cy + wide, cz + thick],
    distance: (x, y, z) => Math.hypot(Math.hypot(x - cx, y - cy) - radius, z - cz) - thick,
  };
}

/** A lying toothed wheel with spokes. `turn` is in radians. */
export function gear(
  [cx, cy, z0]: Vec,
  radius: number,
  z1: number,
  {
    teeth,
    spokes,
    turn,
    tooth = radius * 0.16,
  }: {
    teeth: number;
    spokes: number;
    turn: number;
    tooth?: number;
  },
  material: Material,
): Part {
  const wide = radius + tooth;
  const middle = (z0 + z1) / 2;
  const half = (z1 - z0) / 2 - 1;
  return {
    material,
    bounds: [cx - wide, cy - wide, z0, cx + wide, cy + wide, z1],
    distance: (x, y, z) => {
      const r = Math.hypot(x - cx, y - cy);
      const angle = Math.atan2(y - cy, x - cx) - turn;
      // A smooth square wave makes teeth with slanted sides.
      const wave = Math.min(Math.max(Math.cos(angle * teeth) * 2.2, -1), 1);
      let flat = r - radius - (tooth * (wave - 1)) / 2 - tooth / 2;
      if (spokes > 0) {
        const step = (2 * Math.PI) / spokes;
        const near = Math.abs(((((angle % step) + step * 1.5) % step) - step / 2) * r);
        const gap = Math.max(radius * 0.32 - r, r - radius * 0.74, radius * 0.1 - near);
        flat = Math.max(flat, -gap);
      }
      const up = Math.abs(z - middle) - half;
      return (
        (Math.hypot(clampZero(flat + 1), clampZero(up)) + Math.min(Math.max(flat + 1, up), 0) - 1) *
        0.7
      );
    },
  };
}

/** The part with a piece taken out of it. */
export function without(part: Part, ...holes: Part[]): Part {
  return {
    ...part,
    distance: (x, y, z) => {
      let distance = part.distance(x, y, z);
      for (const hole of holes) distance = Math.max(distance, -hole.distance(x, y, z));
      return distance;
    },
  };
}

/** Turns a part around an upright axis by quarter turns, clockwise on the screen. */
export function turned(part: Part, quarters: number, cx: number, cy: number): Part {
  const q = ((quarters % 4) + 4) % 4;
  if (q === 0) return part;
  const forward = (x: number, y: number): [number, number] => {
    let [dx, dy] = [x - cx, y - cy];
    for (let i = 0; i < q; i++) [dx, dy] = [-dy, dx];
    return [cx + dx, cy + dy];
  };
  const [x0, y0, z0, x1, y1, z1] = part.bounds;
  const [ax, ay] = forward(x0, y0);
  const [bx, by] = forward(x1, y1);
  const back = (inner: Distance): Distance =>
    q === 1
      ? (x, y, z) => inner(cx + (y - cy), cy - (x - cx), z)
      : q === 2
        ? (x, y, z) => inner(2 * cx - x, 2 * cy - y, z)
        : (x, y, z) => inner(cx - (y - cy), cy + (x - cx), z);
  const { pattern } = part.material;
  return {
    distance: back(part.distance),
    material: pattern ? { ...part.material, pattern: back(pattern) } : part.material,
    bounds: [Math.min(ax, bx), Math.min(ay, by), z0, Math.max(ax, bx), Math.max(ay, by), z1],
  };
}

// Noise

function lattice(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise from 0 to 1. With a period, it repeats after so many steps in x and y. */
export function noise(x: number, y: number, z = 0, period = 0): number {
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [fx, fy, fz] = [ease(x - ix), ease(y - iy), ease(z - iz)];
  const wrap = (value: number) => (period ? ((value % period) + period) % period : value);
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    const [dx, dy, dz] = [i & 1, (i >> 1) & 1, i >> 2];
    const weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz);
    if (weight > 0) sum += weight * lattice(wrap(ix + dx), wrap(iy + dy), iz + dz);
  }
  return sum;
}

// Rendering

const toLinear = (value: number) => (value / 255) ** 2.2;
const toScreen = (value: number) => 255 * Math.min(Math.max(value, 0), 1) ** (1 / 2.2);

/** Which part `nearest` found last. */
let foundPart: Part | null = null;

/** Distance to the nearest part, if it is closer than `within`. */
function nearest(parts: readonly Part[], x: number, y: number, z: number, within = 1e9): number {
  let best = within;
  let found: Part | null = null;
  for (const part of parts) {
    const bounds = part.bounds;
    const dx = Math.max(bounds[0] - x, x - bounds[3], 0);
    const dy = Math.max(bounds[1] - y, y - bounds[4], 0);
    const dz = Math.max(bounds[2] - z, z - bounds[5], 0);
    if (best > 0 && dx * dx + dy * dy + dz * dz >= best * best) continue;
    const distance = part.distance(x, y, z);
    if (distance < best) {
      best = distance;
      found = part;
    }
  }
  foundPart = found;
  return best;
}

/**
 * Draws a scene whose ground takes `width` x `depth` pixels. The picture is `above` pixels taller,
 * for what stands up.
 */
export function render(scene: Scene, width: number, depth: number, above: number): Picture {
  const height = depth + above;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const top = Math.max(...scene.parts.map((part) => part.bounds[5])) + 1;
  const BLOCK = 16;
  const slant = Math.hypot(1, TILT);

  for (let by = 0; by < height; by += BLOCK) {
    for (let bx = 0; bx < width; bx += BLOCK) {
      // Only parts that can show in this block.
      const seen = scene.parts.filter(({ bounds: [x0, y0, z0, x1, y1, z1] }) => {
        const [up, down] = [y0 - TILT * z1 + above, y1 - TILT * z0 + above];
        return x0 <= bx + BLOCK && x1 >= bx && up <= by + BLOCK && down >= by;
      });
      if (seen.length === 0) continue;
      // Only parts that can keep light from this block: those between it and the sun.
      const [deepest, longest] = [by + BLOCK - above + TILT * top + 12, top / LIGHT[2] + 12];
      const near = scene.parts.filter(
        ({ bounds: [x0, y0, , x1, y1] }) =>
          x0 <= bx + BLOCK + 12 &&
          x1 >= bx - 12 + LIGHT[0] * longest &&
          y0 <= deepest &&
          y1 >= by - above - 12 + LIGHT[1] * longest,
      );
      for (let py = by; py < Math.min(by + BLOCK, height); py++) {
        for (let px = bx; px < Math.min(bx + BLOCK, width); px++) {
          const sum = [0, 0, 0];
          let hits = 0;
          for (let s = 0; s < SAMPLES * SAMPLES; s++) {
            const sx = px + ((s % SAMPLES) + 0.5) / SAMPLES;
            const sy = py + (Math.floor(s / SAMPLES) + 0.5) / SAMPLES - above;
            let z = top;
            let hit: Part | null = null;
            for (let step = 0; step < 160 && z > -0.5; step++) {
              const distance = nearest(seen, sx, sy + TILT * z, z);
              if (distance < 0.05) {
                hit = foundPart;
                break;
              }
              z -= Math.max(distance / slant, 0.04);
            }
            if (!hit) continue;
            hits++;
            const color = shade(near, scene.lamps ?? [], hit, sx, sy + TILT * z, z);
            for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (color[c] ?? 0);
          }
          if (hits === 0) continue;
          const at = (py * width + px) * 4;
          for (let c = 0; c < 3; c++) pixels[at + c] = toScreen((sum[c] ?? 0) / hits);
          pixels[at + 3] = (255 * hits) / SAMPLES ** 2;
        }
      }
    }
  }
  return { width, height, pixels };
}

function shade(
  parts: readonly Part[],
  lamps: readonly Lamp[],
  part: Part,
  x: number,
  y: number,
  z: number,
): Vec {
  const { color, shine = 0.2, grime = 0.35, wear = 0, glow = 0, pattern } = part.material;
  const slopeAt = (e: number): Vec =>
    unit([
      part.distance(x + e, y, z) - part.distance(x - e, y, z),
      part.distance(x, y + e, z) - part.distance(x, y - e, z),
      part.distance(x, y, z + e) - part.distance(x, y, z - e),
    ]);
  const normal = slopeAt(0.4);
  const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  // Light that reaches this point past the other parts.
  let sun = Math.max(dot(normal, LIGHT), 0);
  if (sun > 0) {
    let soft = 1;
    for (let t = 1.5; t < 90;) {
      const height = z + normal[2] + LIGHT[2] * t;
      const distance = nearest(
        parts,
        x + normal[0] + LIGHT[0] * t,
        y + normal[1] + LIGHT[1] * t,
        height,
        20,
      );
      soft = Math.min(soft, (distance * 7) / t);
      if (soft < 0.02) break;
      t += Math.max(distance, 0.8);
    }
    sun *= Math.max(soft, 0);
  }
  // Corners get less light from the sky.
  let open = 1;
  for (const reach of [2, 5, 10]) {
    const distance = nearest(
      parts,
      x + normal[0] * reach,
      y + normal[1] * reach,
      z + normal[2] * reach,
      reach,
    );
    open -= (Math.max(reach - distance, 0) / reach) * 0.24;
  }

  const dirt = noise(x / 9, y / 9, z / 9) * 0.6 + noise(x / 2.5, y / 2.5, z / 2.5) * 0.4;
  let tone = 1 - grime * (dirt - 0.35) * 1.4;
  const drawn = pattern ? pattern(x, y, z) : 1;
  tone *= drawn;
  // Where the surface turns quickly, paint is worn off.
  const edge = 1 - dot(normal, slopeAt(2.2));
  const worn = Math.min(edge * 4, 1) * wear * (0.4 + dirt);

  const view: Vec = unit([0, TILT, 1]);
  const half = unit([LIGHT[0] + view[0], LIGHT[1] + view[1], LIGHT[2] + view[2]]);
  const mirror = Math.max(dot(normal, half), 0) ** 24 * shine * sun * 1.6;
  const sky = SKY * open * (0.55 + 0.45 * normal[2]);

  const result: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const own = toLinear(color[c] ?? 0);
    // Bare metal is a brighter shade of the same colour, and mirrors in it.
    const bare = own * (1 + worn * 1.3) + worn * 0.02;
    const tint = 0.25 + own * 2.2;
    // The sun is slightly warm and the sky slightly cold.
    const warm = [1.06, 1, 0.92][c] ?? 1;
    const cold = [0.92, 0.98, 1.1][c] ?? 1;
    let light = sun * SUN * warm + sky * cold;
    for (const lamp of lamps) {
      const to: Vec = [lamp.at[0] - x, lamp.at[1] - y, lamp.at[2] - z];
      const distance = Math.hypot(...to);
      const facing = Math.max(dot(normal, unit(to)) * 0.8 + 0.2, 0);
      const fade = Math.max(1 - distance / lamp.reach, 0) ** 2;
      light += toLinear(lamp.color[c] ?? 0) * facing * fade * 4;
    }
    result[c] = bare * tone * light * (1 - Math.min(glow, 1)) + mirror * tint + own * glow * drawn;
  }
  return result;
}
