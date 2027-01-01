import { TILE_SIZE } from '../shared/grid';
import type { PlanetId } from '../shared/planet';
import { Brushes } from './brushes';
import { BuildingsView } from './buildingsView';
import { BallCamera } from './ballCamera';
import { WorldCamera, type View, type WorldEye } from './camera';
import { FarView } from './farView';
import { breakingAt, FLASH, lurchAt, type FarewellPicture } from './farewell';
import { load, pixelsOf, readImage, readJson } from './files';
import { BEYOND, Dark } from './fog';
import { AIR } from './globe';
import { CORRUPTION_SHEET, ORE_SHEET, SHEETS } from './ground';
import { WorldInput } from './input';
import { Overlay } from './overlay';
import { addEdge, edgeRadius } from './planetEdge';
import { PlanetGround } from './planetGround';
import { Lift, nearnessOf, raisedUnder, Relief, type Rise } from './relief';
import { readAtlas } from './render/atlas';
import type { BallLight } from './render/ballLight';
import { BallScreen } from './render/ballScreen';
import { BreakPass } from './render/breakPass';
import { makePieces, type Pieces } from './render/pieces';
import { CapPass } from './render/capPass';
import type { Context, Texture } from './render/context';
import { GroundPass, SMALLEST_GROUND, type Layer } from './render/groundPass';
import {
  altitudeAt,
  canvasSize,
  type BallView,
  type Point,
  type Projection,
} from './render/projection';
import { RELIEF_IMAGE } from './render/reliefSheet';
import { Shapes } from './render/shapes';
import { GLOWS, type Scenery } from './scenery';
import { SKY } from './sky';
import { Stage } from './stage';
import { startView } from './startView';
import { NOTHING_HEARD, WorldSound } from './worldSound';
import type { WorldViewOptions } from './worldSource';

/** How many smaller copies a sheet gets, against flicker when zoomed out. The others get none. */
const SMALLER: Readonly<Record<string, number>> = {
  'borders.png': 12,
  [CORRUPTION_SHEET]: 11,
  [ORE_SHEET]: 11,
};
const SMALLER_SPRITES = 11;

/** The cracks of a planet that breaks up are thinner than anything on the screen until then. */
const UNSEEN = 0.001;

/** The files that the world is drawn from. `null` stands for one that could not be loaded. */
interface Pictures {
  atlas: ReturnType<typeof readAtlas>;
  /** In the order of the atlas. */
  sprites: (HTMLImageElement | null)[];
  /** How high buildings are. */
  relief: Relief | null;
  ground: ReadonlyMap<string, HTMLImageElement | null>;
  /** Whether nothing is missing. */
  isComplete: boolean;
}

/** Everything that is on the GPU, so that it can be made anew from what is not. */
interface OnGpu {
  context: Context;
  sheets: ReadonlyMap<string, Texture>;
  ground: GroundPass;
  brushes: Brushes;
  planets: Map<PlanetId, { edge: Shapes; dark: Texture }>;
  /** Only for a planet with a belt. */
  ball: { screen: BallScreen; caps: CapPass; breaking: BreakPass | null } | null;
}

/** What is kept of a planet that has been in view. */
interface Planet {
  ground: PlanetGround;
  dark: Dark;
  /** Where the camera was when the other one came into view. */
  view: View;
}

async function loadPictures(scenery: Scenery): Promise<Pictures> {
  // Rime may come into view later. Which looks there are besides is known from the start.
  const sheets = [SHEETS.rime, SHEETS[scenery]].flatMap(({ ground, borders }) => [ground, borders]);
  const files = [...new Set([...sheets, CORRUPTION_SHEET, ORE_SHEET])];
  const [atlas, ...images] = await Promise.all([
    load('sprites.json', async (address) => readAtlas(await readJson(address))),
    ...files.map((file) => load(file, readImage)),
  ]);
  const sprites = await Promise.all((atlas?.images ?? []).map((file) => load(file, readImage)));
  const heights = sprites[atlas?.images.indexOf(RELIEF_IMAGE) ?? -1];
  return {
    atlas: atlas ?? { images: [], frames: new Map() },
    sprites,
    relief: atlas && heights ? new Relief(atlas.frames, pixelsOf(heights)) : null,
    ground: new Map(files.map((file, i) => [file, images[i] ?? null])),
    isComplete: ![atlas, ...images, ...sprites].includes(null),
  };
}

/** The planet on the screen: draws it, and follows mouse and keys. */
export class WorldView {
  readonly #options: WorldViewOptions;
  readonly #stage: Stage<OnGpu>;
  readonly #camera: WorldEye;
  readonly #buildings: BuildingsView;
  readonly #overlay: Overlay;
  readonly #sound: WorldSound;
  readonly #far: FarView;
  readonly #planets = new Map<PlanetId, Planet>();
  /** The one in view. */
  #planet: PlanetId;
  #input: WorldInput | null = null;
  #lastMs: number | null = null;
  /** What a ball will break into. Made only when it is about to. */
  #pieces: Pieces | null = null;
  #isPrepared = false;
  #relief: Relief | null = null;
  /** Whether there is no graphics card, which would take too long over raised buildings. */
  #isSlow = false;
  readonly #lift = new Lift();
  /** How buildings stand in this frame. `null` on a flat map, where they always are flat. */
  #rise: Rise | null = null;
  readonly #closing = new AbortController();

  constructor(options: WorldViewOptions) {
    this.#options = options;
    const { element, source, settings } = options;
    const { width, height } = element.getBoundingClientRect();
    const { interfaceSize } = settings();
    this.#planet = source.id;
    this.#camera = this.#isBall
      ? new BallCamera(startView(source.world, { width, height, interfaceSize }))
      : new WorldCamera(
          source.world.grid.width * TILE_SIZE,
          startView(source.world),
          edgeRadius(source.world) !== null,
        );
    this.#buildings = new BuildingsView(options);
    this.#overlay = new Overlay(options);
    this.#sound = new WorldSound(options);
    this.#far = new FarView(element);
    this.#stage = new Stage(
      element,
      'world',
      'The game goes on without its picture. Loading the page again may bring it back, but what is not saved is lost.',
    );
    this.#open().catch((error: unknown) => this.#stage.fail(error));
  }

  /** A planet with a belt is seen as a ball, near and from afar. No game has both kinds. */
  get #isBall(): boolean {
    return this.#options.source.world.grid.wraps;
  }

  async #open(): Promise<void> {
    const { element, source, tools, togglePause, switchPlanet, settings } = this.#options;
    const pictures = await loadPictures(source.scenery);
    if (!pictures.isComplete) this.#options.onPicturesMissing();
    this.#relief = pictures.relief;
    this.#stage.open((context) => this.#putOnGpu(context, pictures));
    // Until now, the mouse did nothing here.
    this.#input = new WorldInput(
      element,
      this.#camera,
      tools,
      togglePause,
      () => this.#updateHover(),
      () => settings().cameraSpeed / 100,
      switchPlanet,
      () => this.#goHome(),
      this.#closing.signal,
    );
    requestAnimationFrame((nowMs) => {
      try {
        this.#frame(nowMs);
      } finally {
        // Said to whoever cannot see it. The farewell waits for it too, whatever went wrong here.
        element.ariaBusy = 'false';
      }
    });
  }

  /** Makes everything on the GPU. The planets follow when they are in view. */
  #putOnGpu(context: Context, { atlas, sprites, ground }: Pictures): OnGpu {
    const isBall = this.#isBall;
    this.#isSlow = context.isSlow;
    const texture = (image: HTMLImageElement | null, smaller: number) =>
      image
        ? // A flat map has few zoom levels, where a mix of two sizes costs little.
          context.texture(image, smaller, isBall && context.isSlow)
        : context.texture(new ImageData(1, 1), 0);
    // Without the atlas there are none, but the shaders need one.
    const sheets = (sprites.length > 0 ? sprites : [null]).map((image) =>
      texture(image, SMALLER_SPRITES),
    );
    return {
      context,
      sheets: new Map(
        [...ground].map(([file, image]) => [
          file,
          texture(image, isBall ? SMALLEST_GROUND : (SMALLER[file] ?? 0)),
        ]),
      ),
      ground: new GroundPass(context),
      brushes: new Brushes(context, atlas.frames, sheets),
      planets: new Map(),
      ball: isBall
        ? {
            screen: new BallScreen(context),
            caps: new CapPass(context, GLOWS[this.#options.source.scenery] ? 'molten' : 'ice'),
            // Not before it is needed.
            breaking: null,
          }
        : null,
    };
  }

  /** To the Engine, as close as now. From afar as close as a click leads. */
  #goHome(): void {
    const camera = this.#camera;
    if (!(camera instanceof BallCamera)) return;
    const { x, y } = this.#engine;
    camera.goTo(x, y, camera.isAfar ? altitudeAt(1, camera.view.height) : undefined);
  }

  /** Takes the picture away for good, once something else covers it. */
  stop(): void {
    this.#closing.abort();
    this.#pieces = null;
    this.#stage.close();
    this.#far.close();
    // After a long gap between two frames, the end may be over before the Engine fell silent.
    this.#options.sound.setLoops({});
  }

  #frame(nowMs: number): void {
    if (this.#closing.signal.aborted) return;
    // First of all, so that a frame that breaks off is not the last one.
    requestAnimationFrame((next) => this.#frame(next));
    const elapsedMs = nowMs - (this.#lastMs ?? nowMs);
    this.#lastMs = nowMs;

    const planet = this.#syncPlanet();
    const { element, tools } = this.#options;
    // Not `clientWidth`, which is rounded: the canvas would miss a pixel of the screen at some ratios.
    const { width, height } = element.getBoundingClientRect();
    this.#camera.resize(width, height, devicePixelRatio);
    const farewell = this.#options.farewell();
    if (farewell && this.#camera instanceof BallCamera)
      this.#camera.drawBack(this.#engine, farewell.zoom, elapsedMs);
    if (!farewell) {
      this.#input?.update(elapsedMs);
      if (this.#camera instanceof BallCamera) {
        this.#camera.isCalm = this.#options.settings().calmEffects;
        this.#camera.update(elapsedMs);
      }
    }
    this.#raise(elapsedMs);
    if (!farewell) {
      // The camera may have moved under a still pointer.
      this.#updateHover();
      tools.refresh();
    }

    const { isAfar, zoom, projection } = this.#camera;
    const now = this.#buildings.now();
    // A ball shows itself from afar.
    const isElsewhere = isAfar && !this.#isBall;
    if (!this.#isBall && (isElsewhere || farewell)) this.#showFar(nowMs, farewell);
    else this.#far.hide();
    let heard = NOTHING_HEARD;
    // During a farewell, the planet comes into view over the ground. A ball is there all the time.
    if (this.#isBall || (!isElsewhere && (farewell?.zoom ?? 0) < 1)) {
      this.#stage.draw((onGpu) => {
        if (farewell && projection.kind === 'ball') {
          this.#bidFarewell(onGpu, planet, projection, now, farewell);
          return;
        }
        if (this.#options.isCountingDown() && projection.kind === 'ball')
          this.#prepareEarly(onGpu, projection);
        const { brushes } = onGpu;
        brushes.begin(projection);
        const inView = this.#buildings.add(brushes, projection, now, this.#rise);
        if (!isAfar) heard = inView;
        this.#overlay.add(brushes, zoom);
        this.#draw(onGpu, planet, projection);
      });
    }
    if (farewell) this.#sound.farewell(farewell);
    else this.#sound.hum(now.passed > 0, heard, zoom);
  }

  /** The middle of the Engine of a planet with a belt. */
  get #engine(): Point {
    const { x, y } = this.#options.source.world.start;
    return { x: x * TILE_SIZE, y: y * TILE_SIZE };
  }

  /**
   * The ball that was played on breaks up. Nothing on it moves any more, so once the camera has drawn
   * back it is drawn as a whole only once, and then its pieces take that picture with them. Marks of the
   * tools are left out.
   */
  #bidFarewell(
    onGpu: OnGpu,
    planet: Planet,
    view: BallView,
    now: ReturnType<BuildingsView['now']>,
    farewell: FarewellPicture,
  ): void {
    const { brushes, ball } = onGpu;
    if (!ball) return;
    // Not yet there if the graphics context was lost, or if a save is opened at the very end.
    while (!ball.breaking) this.#prepareBreaking(onGpu, view);
    const { breaking, caps } = ball;
    if (!breaking.has(view)) {
      brushes.begin(view);
      this.#buildings.add(brushes, view, now, this.#rise);
      this.#draw(onGpu, planet, view);
      if (farewell.zoom === 1) breaking.photograph(view);
      // Both in one frame would take long. No crack can be seen yet, unless the graphics context was lost
      // and is back.
      if (farewell.crack < UNSEEN) return;
    }
    this.#drawBreaking(caps, breaking, view, farewell);
  }

  /** While the countdown runs, as the first frame of the end would take long. One part in each frame. */
  #prepareEarly(onGpu: OnGpu, view: BallView): void {
    if (this.#isPrepared) return;
    this.#isPrepared = this.#pieces !== null;
    try {
      this.#prepareBreaking(onGpu, view);
    } catch {
      // The factory can still be drawn. It is tried again at the end, where the player is told.
    }
  }

  /** Makes the next part of what the end of a ball needs. What is drawn here has to be drawn over. */
  #prepareBreaking({ context, ball }: OnGpu, view: BallView): void {
    if (!ball || ball.breaking) return;
    if (!this.#pieces) {
      const { grid, start } = this.#options.source.world;
      this.#pieces = makePieces(grid.key(start.x, start.y));
      return;
    }
    ball.breaking = new BreakPass(context, this.#pieces);
    // Drivers finish a shader when it is first used. So it is used now, on a single pixel.
    context.gl.viewport(0, 0, 1, 1);
    const end: FarewellPicture = { ms: 0, zoom: 1, crack: 1, flash: 1, shake: 0 };
    this.#drawBreaking(ball.caps, ball.breaking, view, end);
  }

  #drawBreaking(
    caps: CapPass,
    breaking: BreakPass,
    view: BallView,
    farewell: FarewellPicture,
  ): void {
    const { opening, falling } = breakingAt(farewell);
    const lurch = lurchAt(farewell.ms, farewell.shake);
    const off = { x: lurch.x, y: -lurch.y };
    const light = this.#light;
    // Brightest while it bursts, and gone with the last fire.
    const glow = 0.1 * opening ** 2 * (1 - falling) ** 2 + 0.55 * falling * (1 - falling) ** 4;
    caps.drawWholeSky(view, light, SKY, {
      off,
      airLeft: Math.max(1 - falling * 3, 0),
      fire: [glow, glow * 0.36, glow * 0.1],
    });
    const flash = farewell.flash * FLASH;
    const colours = { space: SKY.space, flash: SKY.star };
    breaking.draw(view, this.#engine, { opening, falling, flash, off }, light, colours);
  }

  /** Sun and air of a ball. */
  get #light(): BallLight {
    return { air: AIR[this.#options.source.scenery], shinesFrom: null };
  }

  #showFar(nowMs: number, farewell: FarewellPicture | null): void {
    const { source, settings } = this.#options;
    this.#far.frame(
      source.world,
      source.scenery,
      source.isSeen,
      `${source.id} ${source.sightRevision}`,
      nowMs,
      settings().calmEffects,
      farewell,
      this.#camera.isAfar,
    );
  }

  /** The planet in view. Another one is shown where the camera last was. */
  #syncPlanet(): Planet {
    const { id, world, scenery, isSeen } = this.#options.source;
    const last = this.#planets.get(this.#planet);
    if (id === this.#planet && last) return last;
    const camera = this.#camera instanceof WorldCamera ? this.#camera : null;
    if (last && camera) last.view = camera.view;
    this.#planet = id;
    const known = this.#planets.get(id);
    const planet = known ?? {
      ground: new PlanetGround(world, scenery, isSeen),
      dark: new Dark(world),
      view: startView(world),
    };
    this.#planets.set(id, planet);
    camera?.show(planet.view);
    return planet;
  }

  #draw(onGpu: OnGpu, { ground, dark }: Planet, projection: Projection): void {
    const { source } = this.#options;
    const { gl } = onGpu.context;
    const size = canvasSize(projection);
    this.#stage.resize(size);

    const isNewInSight = dark.show(source.world, source.isSeen, String(source.sightRevision));
    if (isNewInSight) ground.reveal(source.isSeen);
    ground.showSpent(source.fields, source.sightRevision);
    ground.corrupt(source.ground, source.tick);
    const planet = this.#planetOnGpu(onGpu, dark);
    if (isNewInSight) onGpu.context.update(planet.dark, dark.picture);

    gl.viewport(0, 0, size.width, size.height);
    gl.clearColor(...SKY.space, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const layers = ground.layers.flatMap(({ sheet, tiles }) => {
      const texture = onGpu.sheets.get(sheet);
      return texture ? [{ sheet: texture, tiles }] : [];
    });
    if (projection.kind === 'ball') this.#drawBall(onGpu, layers, planet.dark, projection);
    else {
      onGpu.ground.draw(layers, projection);
      planet.edge.draw(projection);
      onGpu.brushes.draw(projection, planet.dark);
    }
  }

  #drawBall(onGpu: OnGpu, layers: readonly Layer[], dark: Texture, view: BallView): void {
    const { ground, brushes, ball } = onGpu;
    if (!ball) return;
    const { screen, caps } = ball;
    const light: BallLight = { ...this.#light, isLitLater: true };
    screen.show(view);
    ground.drawOnBall(layers, screen, view, light);
    caps.drawCaps(screen, view, light);
    brushes.draw(view, dark, BEYOND, () => caps.drawSky(screen, view, light, SKY));
  }

  /** What only this planet needs. */
  #planetOnGpu({ context, planets }: OnGpu, dark: Dark) {
    const { id, world, scenery } = this.#options.source;
    const known = planets.get(id);
    if (known) return known;
    const edge = new Shapes(context);
    addEdge(edge, world, scenery);
    const made = { edge, dark: dark.onGpu(context) };
    planets.set(id, made);
    return made;
  }

  /** Whether a part of what is in view was ever uncovered. Places close to each other stand for all. */
  get #isAnythingSeen(): boolean {
    const { world, isSeen } = this.#options.source;
    const { width, height } = this.#camera.projection;
    // From the middle, where it is found at once as a rule.
    return [0.5, 0.35, 0.65, 0.2, 0.8, 0.05, 0.95].some((right) =>
      [0.5, 0.3, 0.7, 0.1, 0.9].some((down) => {
        const at = this.#camera.toWorld(right * width, down * height);
        return (
          at !== null &&
          isSeen(world.grid.column(Math.floor(at.x / TILE_SIZE)), Math.floor(at.y / TILE_SIZE))
        );
      }),
    );
  }

  /** Buildings stand up, but not from afar, nor while there is a tool in hand: they would hide the ground. */
  #raise(elapsedMs: number): void {
    const { tools, settings } = this.#options;
    const isUp = settings().raised && !this.#isSlow && tools.mode === 'select';
    const up = this.#lift.update(isUp, elapsedMs);
    const { projection } = this.#camera;
    this.#rise = null;
    if (projection.kind !== 'ball' || !this.#relief) return;
    const shade = nearnessOf(projection);
    this.#rise = { relief: this.#relief, share: up * shade, shade };
  }

  #updateHover(): void {
    const { source, tools } = this.#options;
    const pointer = this.#input?.pointer;
    const { isAfar } = this.#camera;
    if (this.#isBall) {
      tools.setAfar(isAfar);
      tools.setLost(!isAfar && !this.#isAnythingSeen);
    }
    if (!pointer || (isAfar && !this.#isBall)) {
      tools.hover(null);
      return;
    }
    const { grid, terrainAt } = source.world;
    const { projection } = this.#camera;
    // With a tool in hand, the ground counts.
    if (this.#rise && tools.mode === 'select' && projection.kind === 'ball') {
      const { buildingAt } = source;
      const raised = raisedUnder(projection, pointer, this.#rise, grid, (x, y) => buildingAt(x, y));
      if (raised) {
        tools.hover(raised);
        return;
      }
    }
    const at = this.#camera.toWorld(pointer.x, pointer.y);
    if (!at) {
      tools.hover(null);
      return;
    }
    const x = grid.column(Math.floor(at.x / TILE_SIZE));
    const y = Math.floor(at.y / TILE_SIZE);
    tools.hover(terrainAt(x, y) === null ? null : { x, y });
  }
}
