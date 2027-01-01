import { BUILDINGS } from '../data/buildings';
import type { Located, PowerKind, Tile } from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import type { Grid } from '../world/grid';
import { COLORS, hex } from './colors';
import { poleTop } from './effects';
import type { Frame } from './render/atlas';
import { Batch } from './render/batch';
import type { Context, Texture } from './render/context';
import { cutFor, WHOLE } from './render/cut';
import { RaisedPass } from './render/raisedPass';
import { LightPass, type Shade } from './render/lightPass';
import type { Projection } from './render/projection';
import { Shapes, type ShapeList } from './render/shapes';

export const WIRE: Readonly<Record<PowerKind, number>> = {
  normal: hex(COLORS.copper),
  infernal: hex(COLORS.blood),
};

/** From mast to mast, the shorter way, hanging down a little. */
export function addWire(shapes: ShapeList, a: Tile, b: Tile, colour: number, grid: Grid): void {
  const [from, to] = [poleTop(a), poleTop({ x: a.x + grid.across(a.x, b.x), y: b.y })];
  const sag = Math.hypot(to.x - from.x, to.y - from.y) * 0.045;
  const points = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t + sag * 4 * t * (1 - t),
    lift: from.lift - sag * 1.6 * t * (1 - t),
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
  /** Conveyors, items, shadows and machines, in this order. */
  readonly standing: Batch;
  /** The same machines once more, as far as they stand up. */
  readonly raised: RaisedPass;
  /** Where items go in and out. */
  readonly ports: Batch;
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
    this.raised = new RaisedPass(context, frames, sheets);
    this.ports = batch();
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

  /**
   * Drops everything but the wires, as a frame that broke off leaves its pictures behind. What is added
   * from now on is meant for this view.
   */
  begin(projection: Projection): void {
    const { standing, raised, ports, glows, sparks, smoke, flakes, barges, preview } = this;
    const { overlay, markers } = this;
    for (const layer of [standing, raised, ports, glows, sparks, smoke, flakes, barges, preview])
      layer.begin(projection);
    markers.begin(projection);
    overlay.clear();
    overlay.cut = cutFor(projection);
    // These stay while the view moves.
    this.wires.cut = { ...cutFor(projection), isSeen: WHOLE.isSeen };
  }

  /**
   * Draws all that was added since `begin`. `dark` is laid over the light, and `beyond` over the caps of
   * a ball. `drawSky` is called once all that light falls on is there.
   */
  draw(projection: Projection, dark: Texture, beyond?: Shade, drawSky?: () => void): void {
    for (const layer of [this.standing, this.raised, this.ports]) layer.draw(projection);
    this.light.cover(dark, beyond);
    this.light.end();
    drawSky?.();
    const { glows, wires, sparks, smoke, flakes, barges, preview, overlay, markers } = this;
    const lit: readonly unknown[] = [wires, smoke, barges];
    for (const layer of [glows, wires, sparks, smoke, flakes, barges, preview, overlay, markers])
      layer.draw(projection, lit.includes(layer));
  }
}
