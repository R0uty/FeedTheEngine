export const ZOOM_LEVELS = [0.25, 0.5, 1, 2] as const;

/** What the screen shows: the world point in its middle, and the zoom. */
export interface View {
  readonly x: number;
  readonly y: number;
  readonly zoom: (typeof ZOOM_LEVELS)[number];
}

/** How far the view may go past the world's edge, in screen pixels, so the HUD never hides a tile. */
const EDGE_MARGIN = 96;

/** Which part of the world the screen shows. The only place that converts between the two. */
export class WorldCamera {
  readonly #worldSize: number;
  #width = 1;
  #height = 1;
  /** World point in the middle of the screen. */
  #x: number;
  #y: number;
  #level: number;

  constructor(worldSize: number, start: View = { x: worldSize / 2, y: worldSize / 2, zoom: 1 }) {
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

  resize(width: number, height: number): void {
    this.#width = width;
    this.#height = height;
    this.#clamp();
  }

  /** Moves the view by a distance in screen pixels. */
  pan(dx: number, dy: number): void {
    this.#x += dx / this.zoom;
    this.#y += dy / this.zoom;
    this.#clamp();
  }

  /** Changes the zoom level while keeping the world point at this screen position in place. */
  zoomBy(levels: number, screenX: number, screenY: number): void {
    const before = this.toWorld(screenX, screenY);
    this.#level = Math.min(Math.max(this.#level + levels, 0), ZOOM_LEVELS.length - 1);
    const after = this.toWorld(screenX, screenY);
    this.#x += before.x - after.x;
    this.#y += before.y - after.y;
    this.#clamp();
  }

  toWorld(screenX: number, screenY: number): { x: number; y: number } {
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
