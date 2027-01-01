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
  /** How often it could not be drawn. */
  failures: number;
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
/** Drawing it may be what takes the context away, and that must not go on for ever. */
const MOST_FAILURES = 3;
const NO_STARS = { space: SKY.space, star: SKY.space };

const waiting: Job[] = [];
/** Those that could not be drawn. They get another try once there is another context. */
const undrawn = new Set<Job>();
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
  const job: Job = { target, planet, map, failures: 0 };
  waiting.push(job);
  shown += 1;
  ask();
  return () => {
    const at = waiting.indexOf(job);
    if (at >= 0) waiting.splice(at, 1);
    undrawn.delete(job);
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
    if (!job) return;
    ask();
    if (job.map === 'belt' && studio?.context.isLost) {
      undrawn.add(job);
      return;
    }
    try {
      if (job.map === 'round') drawRound(job);
      else if (!drawBall(job)) putAside(job);
      isBroken = false;
    } catch (error) {
      if (job.map === 'belt') putAside(job);
      // Without its context, nothing can be made. It comes back.
      if (job.map === 'belt' && studio?.context.isLost) return;
      if (!isBroken) console.error('Could not draw the planet.', error);
      isBroken = true;
    }
  });
}

function putAside(job: Job): void {
  job.failures += 1;
  if (job.failures < MOST_FAILURES) undrawn.add(job);
}

/** To be called once there is a new context. */
function tryAgain(): void {
  waiting.unshift(...undrawn);
  undrawn.clear();
  ask();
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

function openStudio(): Studio {
  const canvas = document.createElement('canvas');
  const opened = { canvas, context: new Context(canvas), ball: null };
  // What was drawn before is not touched by the loss.
  canvas.addEventListener('webglcontextlost', (event) => {
    // Otherwise it would never come back.
    event.preventDefault();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    // One that was lost when the star map was closed comes back once more.
    if (studio?.canvas !== canvas) {
      release(opened.context);
      return;
    }
    studio = { canvas, context: new Context(canvas), ball: null };
    tryAgain();
  });
  return opened;
}

/** Returns whether it could, which it cannot if the browser takes the context away meanwhile. */
function drawBall({ target, planet: { seed, kind, look } }: Job): boolean {
  if (!studio) {
    studio = openStudio();
    // The browser may have refused one before.
    tryAgain();
  }
  const { canvas } = studio;
  const ball = (studio.ball ??= new BareBall(studio.context));
  const { width, height } = target;
  [canvas.width, canvas.height] = [width, height];
  const camera = new BallCamera();
  camera.resize(width, height);
  const layers = bareLayers(makePlanet(seed, kind), look);
  ball.draw({ layers, look }, images, camera.view, NO_STARS);
  // Then the canvas is empty.
  if (studio.context.isLost) return false;
  copy(canvas, target);

  const on = target.getContext('2d');
  if (!on) return true;
  const radius = (GLOBE_SHARE * Math.min(width, height)) / 2;
  const [x, y] = [width / 2, height / 2];
  const edge = on.createRadialGradient(x, y, radius, x, y, radius * AIR_ENDS);
  edge.addColorStop(0, '#000');
  edge.addColorStop(1, '#0000');
  on.globalCompositeOperation = 'destination-in';
  on.fillStyle = edge;
  on.fillRect(0, 0, width, height);
  on.globalCompositeOperation = 'source-over';
  return true;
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

const release = ({ gl }: Context): void => gl.getExtension('WEBGL_lose_context')?.loseContext();

function close(): void {
  if (shown > 0) return;
  if (studio) release(studio.context);
  studio = null;
  images.clear();
}
