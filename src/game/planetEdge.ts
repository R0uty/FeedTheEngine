import type Phaser from 'phaser';
import { TILE_SIZE } from '../shared/grid';
import type { WorldMap } from '../world/generateWorld';
import { hashUnit } from '../world/noise';
import { COLORS } from './colors';
import type { ShapeList } from './render/shapes';
import type { Scenery } from './scenery';

// Where a round planet ends: shade towards its edge, a thin layer of air, and stars.

/** Tiles have corners, the planet has none. This far out no corner of its tiles sticks out. */
const BEYOND = 0.75;
/** Covers the outer tiles, which only fill the gaps between corners and edge. */
const COVER = 3;
const SEGMENTS = 180;
const STARS = 700;
const AIR: Readonly<Record<Scenery, number>> = {
  cinder: 0xc8622a,
  green: 0x86a890,
  rime: 0x7fb0e0,
};
const SPACE = Number.parseInt(COLORS.iron.slice(1), 16);
const STAR = Number.parseInt(COLORS.bone.slice(1), 16);

/** In pixels from the middle of the map. `null` for a square map. */
export function edgeRadius({ radius, size, terrainAt }: WorldMap): number | null {
  const isRound = terrainAt(0, 0) === null && radius < size / 2;
  return isRound ? (radius + BEYOND) * TILE_SIZE : null;
}

export interface Star {
  /** In pixels of the world. */
  x: number;
  y: number;
  size: number;
  alpha: number;
}

export function stars(world: WorldMap): Star[] {
  const edge = edgeRadius(world);
  if (edge === null) return [];
  const side = world.size * TILE_SIZE;
  // Also seen past the corners of the map, where the camera may go a little.
  const [from, length] = [-side * 0.1, side * 1.2];
  return Array.from({ length: STARS }, (_, i) => {
    const roll = (salt: number) => hashUnit(i, salt, 79);
    return {
      x: from + roll(1) * length,
      y: from + roll(2) * length,
      size: 5 + roll(3) ** 3 * 14,
      alpha: 0.25 + 0.75 * roll(4),
    };
  }).filter(({ x, y }) => Math.hypot(x - side / 2, y - side / 2) > edge + 4 * TILE_SIZE);
}

/** Adds all of it. Nothing for a square map. */
export function addEdge(
  shapes: Pick<ShapeList, 'triangle' | 'rect'>,
  world: WorldMap,
  scenery: Scenery,
): void {
  const edge = edgeRadius(world);
  if (edge === null) return;
  const middle = (world.size * TILE_SIZE) / 2;
  /** From one opacity at the inner side to another at the outer one. */
  const ring = (inner: number, outer: number, colour: number, from: number, to = from) => {
    const at = (radius: number, i: number) => {
      const angle = (i / SEGMENTS) * 2 * Math.PI;
      return { x: middle + radius * Math.cos(angle), y: middle + radius * Math.sin(angle) };
    };
    for (let i = 0; i < SEGMENTS; i++) {
      shapes.triangle(at(inner, i), at(outer, i), at(outer, i + 1), colour, [from, to, to]);
      shapes.triangle(at(inner, i), at(outer, i + 1), at(inner, i + 1), colour, [from, to, from]);
    }
  };
  const air = AIR[scenery];
  // The ground falls away into the dark.
  ring(edge - 5.5 * TILE_SIZE, edge, 0x000000, 0, 0.55);
  ring(edge, edge + COVER * TILE_SIZE, SPACE, 1);
  ring(edge - 8, edge + 14, air, 0.7);
  ring(edge + 14, edge + 1.5 * TILE_SIZE, air, 0.45, 0.16);
  ring(edge + 1.5 * TILE_SIZE, edge + 5 * TILE_SIZE, air, 0.16, 0);
  for (const { x, y, size, alpha } of stars(world)) shapes.rect(x, y, size, size, STAR, alpha);
}

/** Draws all of it once. `null` for a square map. */
export function drawEdge(
  scene: Phaser.Scene,
  world: WorldMap,
  scenery: Scenery,
): Phaser.GameObjects.Graphics | null {
  if (edgeRadius(world) === null) return null;
  const graphics = scene.add.graphics();
  addEdge(
    {
      triangle(a, b, c, colour, [first, second, third]) {
        // A triangle takes the first three opacities, one for each corner.
        graphics.fillGradientStyle(colour, colour, colour, colour, first, second, third, third);
        graphics.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
      },
      rect: (x, y, w, h, colour, alpha) => graphics.fillStyle(colour, alpha).fillRect(x, y, w, h),
    },
    world,
    scenery,
  );
  return graphics;
}
