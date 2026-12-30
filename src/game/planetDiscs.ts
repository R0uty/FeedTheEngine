import type { SystemPlanet } from '../shared/planet';
import { generateWorld } from '../world/generateWorld';
import { Globe } from './globe';
import { paintPlanet } from './planetPicture';
import { sceneryOf } from './scenery';

/** Browsers allow only a few canvases with a graphics context, so all planets are drawn on this one. */
let shared: { canvas: HTMLCanvasElement; globe: Globe | null } | null = null;

/** A planet as a ball that stands still, made from its real map. */
export function drawPlanet(target: HTMLCanvasElement, { seed, kind, look }: SystemPlanet): void {
  if (!shared) {
    const canvas = document.createElement('canvas');
    shared = { canvas, globe: Globe.on(canvas) };
  }
  const { canvas, globe } = shared;
  const context = target.getContext('2d');
  if (!globe || !context) return;
  const scenery = sceneryOf('home', look);
  const world = generateWorld(seed, 'home', 'round', kind);
  [canvas.width, canvas.height] = [target.width, target.height];
  globe.show(paintPlanet(world, scenery), world.radius, scenery, false);
  globe.frame(0, true);
  context.clearRect(0, 0, target.width, target.height);
  // At once: what was drawn is gone after this frame.
  context.drawImage(canvas, 0, 0);
}
