import type { Survey } from '../shared/menu';
import type { Ground } from '../shared/planet';
import { generateWorld } from '../world/generateWorld';
import { Globe } from './globe';
import { drawFlat, paintPlanet } from './planetPicture';

const globes = new WeakMap<HTMLCanvasElement, Globe>();
/** In pixels. Sharp enough where the menu shows it, also on fine screens. */
const SIZE = 640;

/** Shows a planet for the menu. `isCalm` is asked again and again, as it may change. */
export function survey(ground: Ground, canvas: HTMLCanvasElement, isCalm: () => boolean): Survey {
  const world = generateWorld(ground.seed, 'home', ground.map);
  const { character } = world;
  const picture = paintPlanet(world);
  const known = globes.get(canvas);
  if (!known) canvas.width = canvas.height = SIZE;
  const globe = ground.map === 'round' ? (known ?? Globe.on(canvas)) : null;
  if (!globe) {
    drawFlat(picture, canvas);
    return { character, stop: () => undefined };
  }
  globes.set(canvas, globe);
  globe.show(picture, world.radius, 'home', false);
  let request = 0;
  const frame = (now: number) => {
    globe.frame(now, isCalm());
    request = requestAnimationFrame(frame);
  };
  frame(performance.now());
  return { character, stop: () => cancelAnimationFrame(request) };
}
