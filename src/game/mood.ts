import { TILE_SIZE } from '../shared/grid';
import type { WorldMap } from '../world/generateWorld';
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
  const [width, height] = [view.width + 80, view.height + 80];
  return Array.from({ length: count }, (_, i) => {
    const roll = (salt: number) => hashUnit(i, salt, 77);
    const near = 0.5 + roll(1);
    const sway = Math.sin(time / (14 + roll(2) * 20) + i) * 14;
    return {
      x: wrap(roll(3) * width + time * 1.5 * near + sway, view.x - 40, width),
      y: wrap(roll(4) * height + time * 0.8 * near, view.y - 40, height),
      scale: (0.3 + 0.5 * near) / Math.max(zoom, 0.5),
      alpha: 0.12 + 0.3 * roll(5) * near,
    };
  });
}

export interface Bank {
  frame: string;
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

/** Long banks of smoke low over the ground. */
export function haze(view: Area, time: number, count: number): Bank[] {
  const reach = 700;
  const [width, height] = [view.width + reach * 2, view.height + reach * 2];
  return Array.from({ length: count }, (_, i) => {
    const roll = (salt: number) => hashUnit(i, salt, 78);
    return {
      frame: `smoke-${i % 3}`,
      x: wrap(roll(1) * width + time * (0.5 + roll(2) * 0.5), view.x - reach, width),
      y: wrap(roll(3) * height - time * 0.12, view.y - reach, height),
      radius: 290 + roll(4) * 350,
      alpha: 0.35 + 0.3 * roll(5),
    };
  });
}
