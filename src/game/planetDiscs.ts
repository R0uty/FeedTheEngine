import type { Look, SystemPlanet } from '../shared/planet';
import { makePlanet } from '../world/belt';
import { generateWorld } from '../world/generateWorld';
import { BallCamera } from './ballCamera';
import { BareBall, bareLayers, bareSheets } from './bareBall';
import { load, readImage } from './files';
import { Globe, GLOBE_SHARE } from './globe';
import { paintPlanet } from './planetPicture';
import { Context } from './render/context';
import { sceneryOf } from './scenery';
import { SKY } from './sky';

// The planets of the star map: small, and they stand still. Browsers allow only a few canvases with a
// graphics context, so all are drawn on one and copied from there.

interface Job {
  readonly target: HTMLCanvasElement;
  readonly planet: SystemPlanet;
  readonly map: 'belt' | 'round';
}

/** What draws planets with a belt. It is given up once no planet is shown any more. */
interface Studio {
  readonly canvas: HTMLCanvasElement;
  readonly context: Context;
  /** `null` until its shaders are there, which a driver may refuse. */
  ball: BareBall | null;
}

/** How long it may take until other planets are shown in the place of the last ones. */
const KEPT_MS = 1000;
/** Beside the ball there is only its air, which ends within the canvas. */
const AIR_ENDS = 1.15;
const NO_STARS = { space: SKY.space, star: SKY.space };

const waiting: Job[] = [];
const images = new Map<string, HTMLImageElement | null>();
const loading = new Set<Look>();
let studio: Studio | null = null;
/** Of round planets. `null` if the browser makes none. */
let round: { canvas: HTMLCanvasElement; globe: Globe | null } | null = null;
let isAsked = false;
let shown = 0;
/** Whether the last one could not be drawn, to say it only once. */
let isBroken = false;

/**
 * Draws a planet as a ball, from its real map, as soon as its turn comes: one in each frame, or the page
 * would stand still meanwhile. Returns what ends that, to be called once the canvas is not shown any more.
 */
export function drawPlanet(
  target: HTMLCanvasElement,
  planet: SystemPlanet,
  map: Job['map'],
): () => void {
  const job = { target, planet, map };
  waiting.push(job);
  shown += 1;
  ask();
  return () => {
    const at = waiting.indexOf(job);
    if (at >= 0) waiting.splice(at, 1);
    shown -= 1;
    if (shown === 0) setTimeout(close, KEPT_MS);
  };
}

function ask(): void {
  if (isAsked || waiting.length === 0) return;
  isAsked = true;
  requestAnimationFrame(() => {
    isAsked = false;
    const next = waiting.findIndex(({ planet, map }) => map === 'round' || isLoaded(planet.look));
    // Whoever waits for pictures asks again once they are there.
    if (next < 0) return;
    const [job] = waiting.splice(next, 1);
    ask();
    try {
      if (job?.map === 'round') drawRound(job);
      else if (job) drawBall(job);
      isBroken = false;
    } catch (error) {
      if (!isBroken) console.error('Could not draw the planet.', error);
      isBroken = true;
    }
  });
}

function isLoaded(look: Look): boolean {
  const sheets = bareSheets(look);
  if (sheets.every((sheet) => images.has(sheet))) return true;
  if (loading.has(look)) return false;
  loading.add(look);
  const missing = sheets.filter((sheet) => !images.has(sheet));
  void Promise.all(missing.map((sheet) => load(sheet, readImage))).then((loaded) => {
    loading.delete(look);
    missing.forEach((sheet, i) => images.set(sheet, loaded[i] ?? null));
    ask();
  });
  return false;
}

function drawBall({ target, planet: { seed, kind, look } }: Job): void {
  // What was drawn before a context was lost is not touched by that.
  if (studio?.context.isLost) studio = null;
  if (!studio) {
    const canvas = document.createElement('canvas');
    studio = { canvas, context: new Context(canvas), ball: null };
  }
  const { canvas } = studio;
  const ball = (studio.ball ??= new BareBall(studio.context));
  const { width, height } = target;
  [canvas.width, canvas.height] = [width, height];
  const camera = new BallCamera();
  camera.resize(width, height);
  const layers = bareLayers(makePlanet(seed, kind), look);
  ball.draw({ layers, look }, images, camera.view, NO_STARS);
  copy(canvas, target);

  const on = target.getContext('2d');
  if (!on) return;
  const radius = (GLOBE_SHARE * Math.min(width, height)) / 2;
  const [x, y] = [width / 2, height / 2];
  const edge = on.createRadialGradient(x, y, radius, x, y, radius * AIR_ENDS);
  edge.addColorStop(0, '#000');
  edge.addColorStop(1, '#0000');
  on.globalCompositeOperation = 'destination-in';
  on.fillStyle = edge;
  on.fillRect(0, 0, width, height);
  on.globalCompositeOperation = 'source-over';
}

/** As older games show the planet that they are played on. */
function drawRound({ target, planet: { seed, kind, look } }: Job): void {
  if (!round) {
    const canvas = document.createElement('canvas');
    round = { canvas, globe: Globe.on(canvas) };
  }
  const { canvas, globe } = round;
  if (!globe) return;
  const scenery = sceneryOf('home', look);
  const world = generateWorld(seed, 'home', 'round', kind);
  [canvas.width, canvas.height] = [target.width, target.height];
  globe.show(paintPlanet(world, scenery), world.radius, scenery, false);
  globe.frame(0, true);
  copy(canvas, target);
}

/** In the same frame: what was drawn is gone after it. */
function copy(canvas: HTMLCanvasElement, target: HTMLCanvasElement): void {
  const on = target.getContext('2d');
  on?.clearRect(0, 0, target.width, target.height);
  on?.drawImage(canvas, 0, 0);
}

function close(): void {
  if (shown > 0) return;
  studio?.context.gl.getExtension('WEBGL_lose_context')?.loseContext();
  studio = null;
  images.clear();
}
