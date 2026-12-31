import type { Tile } from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import type { Look } from '../shared/planet';
import type { BeltPlanet } from '../world/belt';
import { gridOf } from '../world/grid';
import { BallCamera } from './ballCamera';
import { COLORS, hex } from './colors';
import { load, readImage } from './files';
import { AIR } from './globe';
import { CORRUPTION_SHEET, FIRST_DEADLY, ORE_SHEET, scarredTiles } from './ground';
import { PlanetGround } from './planetGround';
import type { BallLight, Colour } from './render/ballLight';
import { BallScreen } from './render/ballScreen';
import { CapPass, type SkyColours } from './render/capPass';
import type { Context, Texture } from './render/context';
import { GroundPass, SMALLEST_GROUND } from './render/groundPass';
import { canvasSize, underPoint, type Point } from './render/projection';
import { GLOWS } from './scenery';
import { Stage } from './stage';

const GRID = gridOf('belt');
/** Pixels that the pointer may move during a click. */
const STEADY = 4;
/** How much closer the wheel comes for each pixel it scrolls. A notch of a mouse has about 100. */
const WHEEL = 0.0017;
const PIXELS_PER_WHEEL_LINE = 40;
const TILT_KEYS: Readonly<Record<string, number>> = { PageUp: 1, PageDown: -1 };
/** Radians for each millisecond. */
const TILT_SPEED = 0.001;
const [LEFT, MIDDLE] = [0, 1];

const colour = (name: keyof typeof COLORS): Colour => {
  const value = hex(COLORS[name]);
  return [(value >> 16) / 255, ((value >> 8) & 0xff) / 255, (value & 0xff) / 255];
};
const SKY: SkyColours = { space: colour('iron'), star: colour('bone') };

interface OnGpu {
  readonly context: Context;
  readonly layers: readonly { sheet: Texture; tiles: PlanetGround['layers'][number]['tiles'] }[];
  readonly screen: BallScreen;
  readonly ground: GroundPass;
  readonly caps: CapPass;
}

/**
 * A planet on which no game is played yet. The player spins it and points at places. It shows ground,
 * lava and old corruption, but never ore: finding it is part of the game.
 */
export class OrbitView {
  readonly camera = new BallCamera();
  /** Called with the tile under the pointer when it changes. `null` beside the belt. */
  onPoint: ((tile: Tile | null) => void) | null = null;
  /** Not called after a drag, nor beside the belt. */
  onClick: ((tile: Tile) => void) | null = null;
  readonly #element: HTMLElement;
  readonly #planet: BeltPlanet;
  readonly #light: BallLight;
  readonly #stage: Stage<OnGpu>;
  readonly #closing = new AbortController();
  readonly #tilting = new Set<string>();
  /** `null` when it is elsewhere, such as over a button. */
  #pointer: Point | null = null;
  /** The button that is held, where it was pressed, and up to where the ground has followed. */
  #held: { button: number; from: Point; last: Point; isDrag: boolean } | null = null;
  #pointed: Tile | null = null;
  #lastMs: number | null = null;
  /** What the canvas shows. */
  #drawn = '';

  constructor(element: HTMLElement, planet: BeltPlanet, look: Look) {
    this.#element = element;
    this.#planet = planet;
    this.#light = { air: AIR[look], shinesFrom: GLOWS[look] ? FIRST_DEADLY : null };
    this.#stage = new Stage(element, 'planet', 'Loading the page again may bring it back.');
    this.#open(look).catch((error: unknown) => this.#stage.fail(error));
  }

  /** Takes everything away again. */
  stop(): void {
    this.#closing.abort();
    this.#stage.close();
  }

  get #isStopped(): boolean {
    return this.#closing.signal.aborted;
  }

  async #open(look: Look): Promise<void> {
    const { scars, terrainAt } = this.#planet;
    const land = { grid: GRID, radius: GRID.width / 2, terrainAt, depositAt: () => null };
    const ground = new PlanetGround(land, look, () => false);
    ground.corrupt({ key: 'old', tiles: () => scarredTiles(scars, GRID) }, 0);
    const layers = ground.layers.filter(
      ({ sheet }) => sheet !== ORE_SHEET && (sheet !== CORRUPTION_SHEET || scars.length > 0),
    );
    const images = await Promise.all(layers.map(({ sheet }) => load(sheet, readImage)));
    if (this.#isStopped) return;
    this.#stage.open((context) => {
      this.#drawn = '';
      return {
        context,
        layers: layers.map(({ tiles }, i) => ({
          tiles,
          sheet: context.texture(
            images[i] ?? new ImageData(1, 1),
            images[i] ? SMALLEST_GROUND : 0,
            context.isSlow,
          ),
        })),
        screen: new BallScreen(context),
        ground: new GroundPass(context),
        caps: new CapPass(context, GLOWS[look] ? 'molten' : 'ice'),
      };
    });
    this.#listen();
    requestAnimationFrame((nowMs) => {
      try {
        this.#frame(nowMs);
      } finally {
        this.#element.ariaBusy = 'false';
      }
    });
  }

  #frame(nowMs: number): void {
    if (this.#isStopped) return;
    // First of all, so that a frame that breaks off is not the last one.
    requestAnimationFrame((next) => this.#frame(next));
    const elapsedMs = nowMs - (this.#lastMs ?? nowMs);
    this.#lastMs = nowMs;

    const { camera } = this;
    const { width, height } = this.#element.getBoundingClientRect();
    camera.resize(width, height, devicePixelRatio);
    for (const code of this.#tilting)
      camera.tiltBy((TILT_KEYS[code] ?? 0) * TILT_SPEED * Math.min(elapsedMs, 100));
    this.#follow();
    camera.update(elapsedMs);
    this.#point();

    const { view } = camera;
    const picture = JSON.stringify(view);
    if (picture === this.#drawn) return;
    this.#stage.draw(({ context: { gl }, layers, screen, ground, caps }) => {
      const size = canvasSize(view);
      this.#stage.resize(size);
      gl.viewport(0, 0, size.width, size.height);
      gl.clearColor(...SKY.space, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      screen.show(view);
      ground.drawOnBall(layers, screen, view, this.#light);
      caps.draw(screen, view, this.#light, SKY);
      this.#drawn = picture;
    });
  }

  /** The ground follows a drag once in each frame, also when the pointer rests. */
  #follow(): void {
    const { camera } = this;
    const held = this.#held;
    if (!held?.isDrag || !this.#pointer) return;
    camera.spin(held.last, this.#pointer);
    held.last = this.#pointer;
  }

  #point(): void {
    const tile = this.#held?.isDrag ? null : this.#tileUnder(this.#pointer);
    const last = this.#pointed;
    if (tile?.x === last?.x && tile?.y === last?.y) return;
    this.#pointed = tile;
    this.onPoint?.(tile);
  }

  #tileUnder(pointer: Point | null): Tile | null {
    const at = pointer && underPoint(this.camera.view, pointer.x, pointer.y);
    if (!at) return null;
    const [x, y] = [GRID.column(Math.floor(at.x / TILE_SIZE)), Math.floor(at.y / TILE_SIZE)];
    return this.#planet.terrainAt(x, y) === null ? null : { x, y };
  }

  #listen(): void {
    const element = this.#element;
    const { signal } = this.#closing;
    const pointOf = (event: MouseEvent): Point => {
      const bounds = element.getBoundingClientRect();
      return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    };
    const isOver = ({ target }: Event) => target instanceof Node && element.contains(target);

    element.addEventListener(
      'mousedown',
      (event) => {
        const { button } = event;
        if (this.#held || (button !== LEFT && button !== MIDDLE)) return;
        // Otherwise the middle button scrolls.
        event.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        // Caught, if it was spinning.
        this.camera.stop();
        const from = pointOf(event);
        this.#pointer = from;
        this.#held = { button, from, last: from, isDrag: false };
      },
      { signal },
    );
    // On the window, so that a drag may leave the planet and end anywhere.
    window.addEventListener(
      'mousemove',
      (event) => {
        const held = this.#held;
        const at = pointOf(event);
        this.#pointer = held || isOver(event) ? at : null;
        if (held && Math.hypot(at.x - held.from.x, at.y - held.from.y) > STEADY) held.isDrag = true;
      },
      { signal },
    );
    window.addEventListener(
      'mouseup',
      (event) => {
        const held = this.#held;
        if (held?.button !== event.button) return;
        // The last of a quick drag may not have been in a frame yet.
        this.#follow();
        this.#held = null;
        this.#pointer = isOver(event) ? pointOf(event) : null;
        if (held.isDrag || held.button !== LEFT || !this.#pointer) return;
        // What was pressed counts, also if the hand was not quite still.
        const tile = this.#tileUnder(held.from);
        if (tile) this.onClick?.(tile);
      },
      { signal },
    );
    document.documentElement.addEventListener(
      'mouseleave',
      () => {
        if (!this.#held) this.#pointer = null;
      },
      { signal },
    );
    element.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const isLines = event.deltaMode === WheelEvent.DOM_DELTA_LINE;
        const delta = event.deltaY * (isLines ? PIXELS_PER_WHEEL_LINE : 1);
        const { x, y } = pointOf(event);
        this.camera.zoomBy(Math.exp(-delta * WHEEL), x, y);
      },
      { passive: false, signal },
    );
    window.addEventListener(
      'keydown',
      (event) => {
        if (!(event.code in TILT_KEYS) || event.target instanceof HTMLInputElement) return;
        event.preventDefault();
        this.#tilting.add(event.code);
      },
      { signal },
    );
    window.addEventListener('keyup', (event) => this.#tilting.delete(event.code), { signal });
    window.addEventListener(
      'blur',
      () => {
        this.#held = null;
        this.#tilting.clear();
      },
      { signal },
    );
  }
}
