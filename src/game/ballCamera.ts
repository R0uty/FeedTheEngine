import { TILE_SIZE } from '../shared/grid';
import { gridOf } from '../world/grid';
import type { WorldEye } from './camera';
import { farnessOf } from './render/ballLight';
import {
  altitudeAt,
  altitudeOfWhole,
  rowToLookAt,
  shrinkOf,
  underPoint,
  zoomFrom,
  type BallView,
  type Point,
} from './render/projection';

const GRID = gridOf('belt');
const SOUTH = GRID.height * TILE_SIZE;
const CLOSEST_ZOOM = 2;
/** From the farthest, the ball fills this much of the shorter side of the screen. */
const FILLED = 0.86;
/** How much closer the wheel comes for each pixel it scrolls. A notch of a mouse has about 100. */
const WHEEL = 0.0017;
const MOST_TILT = (35 * Math.PI) / 180;
/** Tiles smaller than this, in pixels, are too small for tools. */
const TOO_SMALL = 8;
/** After so many milliseconds, a spin that runs out has a third of its speed left. */
const RUNS_OUT = 700;
/** The speed of a drag is its mean over about so many milliseconds. */
const STEADY = 50;
/** In pixels of the screen for each millisecond. */
const STANDS_STILL = 0.01;

const clamp = (value: number, least: number, most: number) =>
  Math.min(Math.max(value, least), most);
const clampRow = (y: number) => clamp(y, 0, SOUTH);
const isOnBelt = (at: Point | null): at is Point => at !== null && at.y >= 0 && at.y <= SOUTH;

/** Which part of a planet with a belt the screen shows. What it looks at never leaves the belt. */
export class BallCamera implements WorldEye {
  /** With calmer effects, a planet does not go on spinning by itself. */
  isCalm = false;
  #x: number;
  #y: number;
  /** Beyond all bounds, the whole planet is shown. */
  #altitude = Infinity;
  /** What was asked for. From afar there is less of it. */
  #tilt = 0;
  #screen = { width: 1, height: 1, ratio: 1 };
  /** World pixels that drags moved it since the last `update`. */
  #dragged: Point | null = null;
  /** World pixels for each millisecond. */
  #speed: Point = { x: 0, y: 0 };

  /** Without a `zoom`, the whole planet is in view. */
  constructor(start: Point & { zoom?: number } = { x: 0, y: SOUTH / 2 }) {
    this.#x = GRID.column(start.x, TILE_SIZE);
    this.#y = clampRow(start.y);
    // From the altitude for a screen one pixel high it changes with the size of the screen.
    if (start.zoom) this.#altitude = altitudeAt(start.zoom, 1);
    this.#limit();
  }

  get view(): BallView {
    const altitude = this.#altitude;
    // Seen from afar, a tilted planet would leave the screen.
    const tilt = this.#tilt * (1 - farnessOf({ ...this.#screen, altitude }));
    return { kind: 'ball', x: this.#x, y: this.#y, altitude, tilt, ...this.#screen };
  }

  get projection(): BallView {
    return this.view;
  }

  get zoom(): number {
    return zoomFrom(this.view) * shrinkOf(this.#y);
  }

  toWorld(screenX: number, screenY: number): Point | null {
    return underPoint(this.view, screenX, screenY);
  }

  /** The same, but `null` on a cap as well. */
  onBelt(screenX: number, screenY: number): Point | null {
    const ground = this.toWorld(screenX, screenY);
    return isOnBelt(ground) ? ground : null;
  }

  /** Whether tools rest: tiles are very small, or the whole planet is in view. */
  get isAfar(): boolean {
    const { view } = this;
    return zoomFrom(view) * TILE_SIZE < TOO_SMALL || view.altitude >= altitudeOfWhole(view);
  }

  /** Things keep their size, unless the whole planet was in view. */
  resize(width: number, height: number, ratio = 1): void {
    const before = this.#screen;
    if (before.width === width && before.height === height && before.ratio === ratio) return;
    if (!(width > 0 && height > 0)) return;
    const wasFarthest = this.#altitude >= this.#farthest;
    this.#screen = { width, height, ratio };
    this.#altitude = wasFarthest ? Infinity : (this.#altitude * height) / before.height;
    this.#limit();
  }

  /** Ends a spin at once. Says whether there was one: a press that catches the planet is no click. */
  stop(): boolean {
    const wasSpinning = [this.#speed, this.#dragged].some((way) => way && (way.x || way.y));
    this.#dragged = null;
    this.#speed = { x: 0, y: 0 };
    return wasSpinning;
  }

  /** Moves the view by a distance on the screen, as measured in its middle. */
  pan(dx: number, dy: number): void {
    this.#speed = { x: 0, y: 0 };
    this.#pan(dx, dy);
  }

  /**
   * Turns the planet, so that the ground under one point of the screen comes under another. To be
   * called in every frame of a drag, also when the pointer rests: the planet goes on spinning if it
   * still moved in the last one.
   */
  spin(from: Point, to: Point): void {
    const before = { x: this.#x, y: this.#y };
    const { view } = this;
    const ground = underPoint(view, from.x, from.y);
    // Beside the belt there is nothing to hold. Around a pole, everything would whirl.
    if (isOnBelt(ground) && isOnBelt(underPoint(view, to.x, to.y))) this.#hold(ground, to);
    else this.#pan(from.x - to.x, from.y - to.y);
    this.#dragged ??= { x: 0, y: 0 };
    this.#dragged.x += GRID.across(before.x, this.#x, TILE_SIZE);
    this.#dragged.y += this.#y - before.y;
  }

  /** `factor` 2 shows things twice as large. The ground at that point of the screen stays there. */
  zoomBy(factor: number, x: number, y: number): void {
    const ground = underPoint(this.view, x, y);
    this.#altitude /= factor;
    this.#limit();
    if (isOnBelt(ground)) this.#hold(ground, { x, y });
  }

  scroll(pixels: number, x: number, y: number): void {
    this.zoomBy(Math.exp(-pixels * WHEEL), x, y);
  }

  /** Up is positive: more of the horizon comes into view. */
  tiltBy(radians: number): void {
    this.#tilt = clamp(this.#tilt + radians, 0, MOST_TILT);
  }

  /** Looks at a place of the map at once, in world pixels. */
  goTo(x: number, y: number, altitude = this.#altitude): void {
    this.#speed = { x: 0, y: 0 };
    this.#x = GRID.column(x, TILE_SIZE);
    this.#y = clampRow(y);
    this.#altitude = altitude;
    this.#limit();
  }

  /** To be called in every frame, after the drags of that frame. */
  update(elapsedMs: number): void {
    // After a while in the background it goes on where it was.
    const ms = clamp(elapsedMs, 0, 100);
    if (ms === 0) return;
    const dragged = this.#dragged;
    this.#dragged = null;
    if (dragged) {
      const share = 1 - Math.exp(-ms / STEADY);
      this.#speed.x += (dragged.x / ms - this.#speed.x) * share;
      this.#speed.y += (dragged.y / ms - this.#speed.y) * share;
      return;
    }
    const { x, y } = this.#speed;
    if (x === 0 && y === 0) return;
    if (this.isCalm || !this.isAfar || Math.hypot(x, y) * zoomFrom(this.view) < STANDS_STILL) {
      this.#speed = { x: 0, y: 0 };
      return;
    }
    this.#x = GRID.column(this.#x + x * ms, TILE_SIZE);
    this.#y = clampRow(this.#y + y * ms);
    const left = Math.exp(-ms / RUNS_OUT);
    this.#speed = { x: x * left, y: y * left };
  }

  get #farthest(): number {
    return altitudeOfWhole(this.#screen, FILLED);
  }

  #limit(): void {
    this.#altitude = clamp(
      this.#altitude,
      altitudeAt(CLOSEST_ZOOM, this.#screen.height),
      this.#farthest,
    );
  }

  #pan(dx: number, dy: number): void {
    const { view } = this;
    const zoom = zoomFrom(view) * shrinkOf(this.#y);
    this.#x = GRID.column(this.#x + dx / zoom, TILE_SIZE);
    this.#y = clampRow(this.#y + dy / (zoom * Math.cos(view.tilt)));
  }

  /** Turns the planet until this ground lies there, or as near as the edges of the belt allow. */
  #hold(ground: Point, at: Point): void {
    const row = rowToLookAt(this.view, ground.y, at);
    if (row === null) return;
    this.#y = clampRow(row);
    const now = underPoint(this.view, at.x, at.y);
    if (now) this.#x = GRID.column(this.#x + ground.x - now.x, TILE_SIZE);
  }
}
