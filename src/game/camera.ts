import type { FlatView, Point, Projection } from './render/projection';

export const ZOOM_LEVELS = [0.25, 0.5, 1, 2] as const;

/** What the screen shows: the world point in its middle, and the zoom. */
export interface View {
  readonly x: number;
  readonly y: number;
  readonly zoom: (typeof ZOOM_LEVELS)[number];
}

/** What a camera over any map can do. */
export interface WorldEye {
  /** Whether tools rest, as the whole planet is in view or tiles are very small. */
  readonly isAfar: boolean;
  /** Pixels of the screen for each world pixel, in the middle of the view. */
  readonly zoom: number;
  readonly projection: Projection;
  /** `ratio` is how many pixels of the canvas each of the screen has. */
  resize(width: number, height: number, ratio?: number): void;
  /** The world point under a point of the screen. `null` where there is only sky. */
  toWorld(screenX: number, screenY: number): Point | null;
  /** Moves the view by a distance in screen pixels. */
  pan(dx: number, dy: number): void;
  /** Goes away by so many pixels of a wheel, or comes closer. What lies at this point stays there. */
  scroll(pixels: number, screenX: number, screenY: number): void;
}

/** How far the view may go past the world's edge, in screen pixels, so the HUD never hides a tile. */
const EDGE_MARGIN = 96;
/** Wheel movement that makes one zoom step. A mouse notch is more; trackpads send many small ones. */
const WHEEL_STEP = 50;

/** Which part of the world the screen shows, and which point of it lies under the pointer. */
export class WorldCamera implements WorldEye {
  readonly #worldSize: number;
  #width = 1;
  #height = 1;
  #ratio = 1;
  /** World point in the middle of the screen. */
  #x: number;
  #y: number;
  #level: number;
  #isAfar = false;
  /** What the wheel moved since the last step. */
  #wheel = 0;
  readonly #canLeave: boolean;

  /** `canLeave` says whether there is a planet to be seen from afar, beyond the last zoom level. */
  constructor(
    worldSize: number,
    start: View = { x: worldSize / 2, y: worldSize / 2, zoom: 1 },
    canLeave = false,
  ) {
    this.#canLeave = canLeave;
    this.#worldSize = worldSize;
    this.#x = start.x;
    this.#y = start.y;
    this.#level = ZOOM_LEVELS.indexOf(start.zoom);
  }

  get x(): number {
    return this.#x;
  }

  get y(): number {
    return this.#y;
  }

  get zoom(): View['zoom'] {
    return ZOOM_LEVELS[this.#level] ?? 1;
  }

  /** Whether the whole planet is in view. The place on the ground is kept meanwhile. */
  get isAfar(): boolean {
    return this.#isAfar;
  }

  get view(): View {
    return { x: this.#x, y: this.#y, zoom: this.zoom };
  }

  /** Looks somewhere else, such as at another world of the same size. */
  show({ x, y, zoom }: View): void {
    this.#x = x;
    this.#y = y;
    this.#level = ZOOM_LEVELS.indexOf(zoom);
    this.#clamp();
  }

  get projection(): FlatView {
    const { x: left, y: top } = this.toWorld(0, 0);
    const [width, height, ratio] = [this.#width, this.#height, this.#ratio];
    return { kind: 'flat', left, top, zoom: this.zoom, width, height, ratio };
  }

  resize(width: number, height: number, ratio = 1): void {
    this.#ratio = ratio;
    this.#width = width;
    this.#height = height;
    this.#clamp();
  }

  pan(dx: number, dy: number): void {
    if (this.#isAfar) return;
    this.#x += dx / this.zoom;
    this.#y += dy / this.zoom;
    this.#clamp();
  }

  scroll(pixels: number, screenX: number, screenY: number): void {
    if (Math.sign(pixels) !== Math.sign(this.#wheel)) this.#wheel = 0;
    this.#wheel += pixels;
    if (Math.abs(this.#wheel) < WHEEL_STEP) return;
    this.step(this.#wheel < 0 ? 1 : -1, screenX, screenY);
    this.#wheel = 0;
  }

  /** From one zoom level to another. What lies at this point of the screen stays there. */
  step(levels: number, screenX: number, screenY: number): void {
    if (this.#isAfar) {
      this.#isAfar = levels <= 0;
      return;
    }
    if (this.#canLeave && this.#level === 0 && levels < 0) {
      this.#isAfar = true;
      return;
    }
    const before = this.toWorld(screenX, screenY);
    this.#level = Math.min(Math.max(this.#level + levels, 0), ZOOM_LEVELS.length - 1);
    const after = this.toWorld(screenX, screenY);
    this.#x += before.x - after.x;
    this.#y += before.y - after.y;
    this.#clamp();
  }

  toWorld(screenX: number, screenY: number): Point {
    return {
      x: this.#x + (screenX - this.#width / 2) / this.zoom,
      y: this.#y + (screenY - this.#height / 2) / this.zoom,
    };
  }

  #clamp(): void {
    this.#x = this.#clampAxis(this.#x, this.#width);
    this.#y = this.#clampAxis(this.#y, this.#height);
  }

  #clampAxis(centre: number, viewSize: number): number {
    const min = (viewSize / 2 - EDGE_MARGIN) / this.zoom;
    const max = this.#worldSize - min;
    return min > max ? this.#worldSize / 2 : Math.min(Math.max(centre, min), max);
  }
}
