import { BUILDINGS } from '../data/buildings';
import type { Located, PowerKind, Tile } from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import { COLORS, hex } from './colors';
import { poleTop } from './effects';
import type { Frame } from './render/atlas';
import { Batch } from './render/batch';
import type { Context, Texture } from './render/context';
import { LightPass } from './render/lightPass';
import type { Projection } from './render/projection';
import { Shapes, type ShapeList } from './render/shapes';

export const WIRE: Readonly<Record<PowerKind, number>> = {
  normal: hex(COLORS.copper),
  infernal: hex(COLORS.blood),
};

/** From mast to mast, hanging down a little. */
export function addWire(shapes: ShapeList, a: Tile, b: Tile, colour: number): void {
  const [from, to] = [poleTop(a), poleTop(b)];
  const sag = Math.hypot(to.x - from.x, to.y - from.y) * 0.045;
  const points = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t + sag * 4 * t * (1 - t),
  }));
  shapes.line(points, 4, colour);
}

/** A picture of a building, which stands on its tiles and reaches above them. */
export function addStanding(
  batch: Pick<Batch, 'add'>,
  frame: string,
  { type, x, y }: Located,
  alpha = 1,
): void {
  const bottom = (y + BUILDINGS[type].size) * TILE_SIZE;
  batch.add(frame, x * TILE_SIZE, bottom, { originX: 0, originY: 1, alpha });
}

/** What the buildings are drawn with. All of it is on the GPU. */
export class Brushes {
  /** Conveyors, items, machines and ports, in this order. */
  readonly standing: Batch;
  readonly light: LightPass;
  // Over the light, from below.
  readonly glows: Batch;
  readonly wires: Shapes;
  readonly sparks: Batch;
  readonly smoke: Batch;
  readonly flakes: Batch;
  readonly barges: Batch;
  /** What is about to be built. */
  readonly preview: Batch;
  readonly overlay: Shapes;
  readonly markers: Batch;
  /** Which wires there are now. */
  wiresKey = '';

  constructor(context: Context, frames: ReadonlyMap<string, Frame>, sheets: readonly Texture[]) {
    const batch = () => new Batch(context, frames, sheets);
    this.standing = batch();
    this.light = new LightPass(context, frames, sheets);
    this.glows = batch();
    this.wires = new Shapes(context);
    this.sparks = batch();
    this.smoke = batch();
    this.flakes = batch();
    this.barges = batch();
    this.preview = batch();
    this.overlay = new Shapes(context);
    this.markers = batch();
  }

  /** Drops everything but the wires. A frame that broke off leaves its pictures behind. */
  clear(): void {
    const { standing, glows, sparks, smoke, flakes, barges, preview, overlay, markers } = this;
    for (const layer of [standing, glows, sparks, smoke, flakes, barges, preview, overlay, markers])
      layer.clear();
  }

  /** Draws all that was added since `clear`. `dark` is laid over the light. */
  draw(projection: Projection, dark: Texture): void {
    this.standing.draw(projection);
    this.light.cover(dark);
    this.light.end();
    const { glows, wires, sparks, smoke, flakes, barges, preview, overlay, markers } = this;
    for (const layer of [glows, wires, sparks, smoke, flakes, barges, preview, overlay, markers])
      layer.draw(projection);
  }
}
