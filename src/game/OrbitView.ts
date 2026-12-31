import type { Tile } from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import type { Look } from '../shared/planet';
import type { BeltPlanet } from '../world/belt';
import { gridOf } from '../world/grid';
import { BallCamera } from './ballCamera';
import { load, readImage } from './files';
import { isTilt, pixelsScrolled, STEADY, TILT_KEYS } from './gestures';
import { AIR } from './globe';
import { CORRUPTION_SHEET, FIRST_DEADLY, ORE_SHEET, scarredTiles } from './ground';
import { addSite, HALF_ENGINE } from './landingSite';
import { PlanetGround } from './planetGround';
import type { BallLight } from './render/ballLight';
import { BallScreen } from './render/ballScreen';
import { CapPass } from './render/capPass';
import type { Context, Texture } from './render/context';
import { cutFor } from './render/cut';
import { GroundPass, SMALLEST_GROUND } from './render/groundPass';
import { canvasSize, shrinkOf, underPoint, zoomFrom, type Point } from './render/projection';
import { Shapes } from './render/shapes';
import { GLOWS } from './scenery';
import { SKY } from './sky';
import { Stage } from './stage';

const GRID = gridOf('belt');
const [LEFT, MIDDLE] = [0, 1];
/** After so many milliseconds, a third of the way to a place is left. */
const GLIDE = 200;
/** In pixels of the screen. Then the planet has arrived. */
const THERE = 0.5;

interface OnGpu {
  readonly context: Context;
  readonly layers: readonly { sheet: Texture; tiles: PlanetGround['layers'][number]['tiles'] }[];
  readonly screen: BallScreen;
  readonly ground: GroundPass;
  readonly caps: CapPass;
  readonly sites: Shapes;
}

/**
 * A planet on which no game is played yet. The player spins it and points at places, where it shows the
 * outline of the Engine. It shows ground, lava and old corruption, but never ore: finding it is part of
 * the game.
 */
export class OrbitView {
  readonly camera = new BallCamera();
  /** Called with the tile under the marker when it changes. `null` beside the belt. */
  onPoint: ((tile: Tile | null) => void) | null = null;
  /** Not called after a drag, nor beside the belt, nor for a press that caught a spin. */
  onClick: ((tile: Tile) => void) | null = null;
  readonly #element: HTMLElement;
  readonly #planet: BeltPlanet;
  readonly #isAllowed: (at: Tile) => boolean;
  readonly #light: BallLight;
  readonly #stage: Stage<OnGpu>;
  readonly #closing = new AbortController();
  readonly #tilting = new Set<string>();
  /** `null` when it is elsewhere, such as over a button. */
  #pointer: Point | null = null;
  /** The button that is held, where it was pressed, and up to where the ground has followed. */
  #held: {
    button: number;
    from: Point;
    last: Point;
    isDrag: boolean;
    /** Whether the planet was spinning. */
    isCaught: boolean;
  } | null = null;
  #pointed: Tile | null = null;
  /**
   * Where the keys have put the marker. It stays there until the mouse moves over the planet. As long as
   * it does, the planet turns to it and then around it, so that it cannot get out of sight.
   */
  #placed: Tile | null = null;
  /** The place that the planet turns to. */
  #goal: Tile | null = null;
  #mark: Tile | null = null;
  #lastMs: number | null = null;
  /** What the canvas shows. */
  #drawn = '';

  constructor(
    element: HTMLElement,
    planet: BeltPlanet,
    look: Look,
    /** Whether the Engine can land with its middle there. Asked for each frame that is drawn. */
    isAllowed: (at: Tile) => boolean,
  ) {
    this.#element = element;
    // The view before on the same element may have been ready.
    element.ariaBusy = 'true';
    this.#planet = planet;
    this.#isAllowed = isAllowed;
    this.#light = { air: AIR[look], shinesFrom: GLOWS[look] ? FIRST_DEADLY : null };
    this.#stage = new Stage(element, 'planet', 'Loading the page again may bring it back.');
    this.#open(look).catch((error: unknown) => {
      if (this.#isStopped) return;
      this.#stage.fail(error);
      element.ariaBusy = 'false';
    });
  }

  /** The tile under the marker. */
  get pointed(): Tile | null {
    return this.#pointed;
  }

  /** Shows where the player wants to land. */
  set mark(at: Tile | null) {
    this.#mark = at;
  }

  /** The marker goes by so many tiles, and the planet turns along. The Engine stays on the belt. */
  move(dx: number, dy: number): void {
    if (this.#held) return;
    const { x, y } = this.camera.view;
    const middle = { x: Math.floor(x / TILE_SIZE), y: Math.floor(y / TILE_SIZE) };
    const from = this.#placed ?? this.#pointed ?? this.#mark ?? middle;
    this.show({
      x: GRID.column(from.x + dx),
      y: Math.min(Math.max(from.y + dy, HALF_ENGINE), GRID.height - HALF_ENGINE),
    });
  }

  /** Puts the marker on a place and turns the planet to it. */
  show(at: Tile): void {
    if (this.#isStopped) return;
    this.camera.stop();
    this.#placed = this.#goal = at;
    // Not only in the next frame: a key may follow at once.
    this.#point();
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
        sites: new Shapes(context),
      };
    });
    this.#listen();
    requestAnimationFrame((nowMs) => {
      try {
        this.#frame(nowMs);
      } finally {
        if (!this.#isStopped) this.#element.ariaBusy = 'false';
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
      camera.tiltBy((TILT_KEYS[code] ?? 0) * Math.min(elapsedMs, 100));
    this.#follow();
    camera.update(elapsedMs);
    this.#glide(elapsedMs);
    this.#point();

    const { view } = camera;
    const picture = JSON.stringify([view, this.#pointed, this.#mark]);
    if (picture === this.#drawn) return;
    this.#stage.draw(({ context: { gl }, layers, screen, ground, caps, sites }) => {
      const size = canvasSize(view);
      this.#stage.resize(size);
      gl.viewport(0, 0, size.width, size.height);
      gl.clearColor(...SKY.space, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      screen.show(view);
      ground.drawOnBall(layers, screen, view, this.#light);
      caps.drawCaps(screen, view, this.#light);
      caps.drawSky(screen, view, this.#light, SKY);
      sites.clear();
      sites.cut = cutFor(view);
      const zoomAt = ({ y }: Tile) => zoomFrom(view) * shrinkOf(y * TILE_SIZE);
      const [pointed, mark] = [this.#pointed, this.#mark];
      const isMarked = pointed?.x === mark?.x && pointed?.y === mark?.y;
      if (pointed && !isMarked)
        addSite(sites, pointed, this.#isAllowed(pointed) ? 'allowed' : 'refused', zoomAt(pointed));
      if (mark) addSite(sites, mark, 'marked', zoomAt(mark));
      sites.draw(view);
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

  /** Turns the planet on towards its goal. With calmer effects it is there at once. */
  #glide(elapsedMs: number): void {
    const { camera } = this;
    const goal = this.#goal;
    if (!goal) return;
    const { view } = camera;
    // The middle of the Engine lies on a corner of its tile.
    const [x, y] = [goal.x * TILE_SIZE, goal.y * TILE_SIZE];
    const [east, south] = [GRID.across(view.x, x, TILE_SIZE), y - view.y];
    const left = camera.isCalm ? 0 : Math.exp(-Math.min(elapsedMs, 100) / GLIDE);
    if (Math.hypot(east, south) * left * zoomFrom(view) < THERE) {
      camera.goTo(x, y);
      this.#goal = null;
    } else camera.goTo(view.x + east * (1 - left), view.y + south * (1 - left));
  }

  #point(): void {
    const tile = this.#held?.isDrag ? null : (this.#placed ?? this.#tileUnder(this.#pointer));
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
    let lastAt: Point | null = null;
    const isOver = ({ target }: Event) => target instanceof Node && element.contains(target);

    element.addEventListener(
      'mousedown',
      (event) => {
        const { button } = event;
        if (this.#held || (button !== LEFT && button !== MIDDLE)) return;
        // Otherwise the middle button scrolls.
        event.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        const isGliding = this.#goal !== null;
        const isCaught = this.camera.stop() || isGliding;
        this.#goal = this.#placed = null;
        const from = pointOf(event);
        this.#pointer = from;
        this.#held = { button, from, last: from, isDrag: false, isCaught };
      },
      { signal },
    );
    // On the window, so that a drag may leave the planet and end anywhere.
    window.addEventListener(
      'mousemove',
      (event) => {
        const held = this.#held;
        const at = pointOf(event);
        // Browsers also say so of a mouse that rests, when the page changes under it.
        if (isOver(event) && (at.x !== lastAt?.x || at.y !== lastAt.y)) this.#placed = null;
        lastAt = at;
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
        if (held.isDrag || held.isCaught || held.button !== LEFT || !this.#pointer) return;
        // What was pressed counts, also if the hand was not quite still.
        const tile = this.#tileUnder(held.from);
        // The mouse may have come here since the last frame. That is told before the click.
        this.#point();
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
        // The marker of the keys lies in the middle, or the planet still turns to it.
        this.#goal = this.#placed;
        const { width, height } = element.getBoundingClientRect();
        const { x, y } = this.#placed ? { x: width / 2, y: height / 2 } : pointOf(event);
        this.camera.scroll(pixelsScrolled(event), x, y);
      },
      { passive: false, signal },
    );
    window.addEventListener(
      'keydown',
      (event) => {
        if (!isTilt(event)) return;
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
