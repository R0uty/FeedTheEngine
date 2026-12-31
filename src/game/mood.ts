import type { Tile } from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import type { WorldMap } from '../world/generateWorld';
import { gridOf } from '../world/grid';
import { hashUnit } from '../world/noise';
import type { Scenery } from './scenery';

// Darkness, firelight and what hangs in the air. Like the other effects, everything follows from
// the time in ticks.

/** The light where nothing burns, as red, green and blue from 0 to 1. Machines stay readable. */
export const AMBIENT: Readonly<Record<Scenery, readonly [number, number, number]>> = {
  cinder: [0.68, 0.65, 0.7],
  green: [0.68, 0.68, 0.68],
  rime: [0.6, 0.68, 0.8],
};
/** With calmer effects there is less contrast. */
const CALM_LIFT = 0.55;

export function ambientColour(scenery: Scenery, calm: boolean): number {
  const [r, g, b] = AMBIENT[scenery].map((v) =>
    Math.round(255 * (calm ? v + (1 - v) * CALM_LIFT : v)),
  );
  return ((r ?? 0) << 16) | ((g ?? 0) << 8) | (b ?? 0);
}

export interface GroundLight {
  /** In pixels of the world. */
  x: number;
  y: number;
  /** From 0 to 1: how much of the block is lava. */
  strength: number;
}

const BELT = gridOf('belt');
const BLOCK = 3;

/** Lava lights the ground around it. One light for each block of tiles is enough. */
export function lavaLights({ grid, terrainAt }: WorldMap): GroundLight[] {
  const lights: GroundLight[] = [];
  for (let top = 0; top < grid.height; top += BLOCK)
    for (let left = 0; left < grid.width; left += BLOCK) {
      const lava: [number, number][] = [];
      for (let y = top; y < top + BLOCK; y++)
        for (let x = left; x < left + BLOCK; x++) if (terrainAt(x, y) === 'lava') lava.push([x, y]);
      if (lava.length === 0) continue;
      const middle = (axis: 0 | 1) =>
        (lava.reduce((sum, tile) => sum + tile[axis], 0) / lava.length + 0.5) * TILE_SIZE;
      lights.push({
        x: middle(0),
        y: middle(1),
        strength: 0.35 + (0.65 * lava.length) / BLOCK ** 2,
      });
    }
  return lights;
}

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Speck {
  x: number;
  y: number;
  scale: number;
  alpha: number;
}

/** Repeats every so many pixels, but always inside the area. */
const wrap = (value: number, from: number, length: number) =>
  from + ((((value - from) % length) + length) % length);

/** Ash, or snow on the frozen planet. It drifts with the wind and stays with the ground. */
export function flakes(view: Area, time: number, zoom: number, count: number): Speck[] {
  return drift(
    { x: view.x - 40, y: view.y - 40 },
    view.width + 80,
    view.height + 80,
    time,
    zoom,
    count,
  );
}

/** Flakes that repeat after `width` and `height`, each shown where it is within the area. */
function drift(
  { x: left, y: top }: Tile,
  width: number,
  height: number,
  time: number,
  zoom: number,
  count: number,
): Speck[] {
  return Array.from({ length: count }, (_, i) => {
    const roll = (salt: number) => hashUnit(i, salt, 77);
    const near = 0.5 + roll(1);
    const sway = Math.sin(time / (14 + roll(2) * 20) + i) * 14;
    return {
      x: wrap(roll(3) * width + time * 1.5 * near + sway, left, width),
      y: wrap(roll(4) * height + time * 0.8 * near, top, height),
      scale: (0.3 + 0.5 * near) / Math.max(zoom, 0.5),
      alpha: 0.12 + 0.3 * roll(5) * near,
    };
  });
}

/** How far it is around a planet. */
const AROUND = BELT.width * TILE_SIZE;
/** Pixels of the world across the screen up to which all is in the air, and from which on nothing is. */
const [CLOSE_BY, TOO_FAR] = [5000, 9000];

/** What hangs in the air is close to the ground, and not seen from afar. From 0 to 1. */
export const closeness = (across: number): number =>
  Math.min(Math.max((TOO_FAR - across) / (TOO_FAR - CLOSE_BY), 0), 1);

/** In each square of the pattern below. About 110 of them are on a wide screen. */
const FLAKES = 1200;

/**
 * The same around a ball, `across` pixels of the world wide and with `at` in its middle. The view comes
 * closer without steps there, and the ground meets itself. So the flakes repeat in squares that fit
 * around the planet, large enough for the view. Those of one size fade in while the others fade out.
 */
export function beltFlakes(at: Tile, across: number, time: number, zoom: number): Speck[] {
  const share = closeness(across);
  if (share === 0) return [];
  const halvings = Math.log2(AROUND / (across * 1.25));
  const whole = Math.floor(halvings);
  return [
    { period: AROUND / 2 ** whole, weight: halvings - whole },
    { period: AROUND / 2 ** (whole - 1), weight: 1 - halvings + whole },
  ].flatMap(({ period, weight }) => {
    const corner = { x: at.x - period / 2, y: at.y - period / 2 };
    return drift(corner, period, period, time, zoom, FLAKES).map((flake) => ({
      ...flake,
      alpha: flake.alpha * weight * share,
    }));
  });
}

export interface Bank {
  frame: string;
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

/** How far a bank may reach into the view from beside it. */
const REACH = 700;
/** Around a whole planet: as many for each screen as on a flat map. */
const BANKS = 260;

/** Long banks of smoke low over the ground. */
export function haze(view: Area, time: number, count: number): Bank[] {
  const corner = { x: view.x - REACH, y: view.y - REACH };
  return banks(corner, view.width + REACH * 2, view.height + REACH * 2, time, count);
}

/** The same all around a planet, wherever the view is. */
export function beltHaze(time: number): Bank[] {
  const height = BELT.height * TILE_SIZE + REACH * 2;
  return banks({ x: 0, y: -REACH }, AROUND, height, time, BANKS).map((bank) => {
    // They come and go beyond the edges of the belt.
    const inside = Math.min(bank.y + REACH, height - REACH - bank.y);
    return { ...bank, alpha: bank.alpha * Math.min(inside / 400, 1) };
  });
}

/** Banks that repeat after `width` and `height`. */
function banks(
  { x: left, y: top }: Tile,
  width: number,
  height: number,
  time: number,
  count: number,
): Bank[] {
  return Array.from({ length: count }, (_, i) => {
    const roll = (salt: number) => hashUnit(i, salt, 78);
    return {
      frame: `smoke-${i % 3}`,
      x: wrap(roll(1) * width + time * (0.5 + roll(2) * 0.5), left, width),
      y: wrap(roll(3) * height - time * 0.12, top, height),
      radius: 290 + roll(4) * 350,
      alpha: 0.35 + 0.3 * roll(5),
    };
  });
}
