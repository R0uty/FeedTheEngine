import { TILE_SIZE } from '../shared/grid';
import type { PlanetId } from '../shared/planet';
import { Brushes } from './brushes';
import { BuildingsView } from './buildingsView';
import { BallCamera } from './ballCamera';
import { WorldCamera, type View, type WorldEye } from './camera';
import { FarView } from './farView';
import type { FarewellPicture } from './farewell';
import { load, readImage, readJson } from './files';
import { BEYOND, Dark } from './fog';
import { AIR } from './globe';
import { CORRUPTION_SHEET, ORE_SHEET, SHEETS } from './ground';
import { WorldInput } from './input';
import { Overlay } from './overlay';
import { addEdge, edgeRadius } from './planetEdge';
import { PlanetGround } from './planetGround';
import { readAtlas } from './render/atlas';
import type { BallLight } from './render/ballLight';
import { BallScreen } from './render/ballScreen';
import { CapPass } from './render/capPass';
import type { Context, Texture } from './render/context';
import { GroundPass, SMALLEST_GROUND, type Layer } from './render/groundPass';
import { canvasSize, type BallView, type Projection } from './render/projection';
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

/** The files that the world is drawn from. `null` stands for one that could not be loaded. */
interface Pictures {
  atlas: ReturnType<typeof readAtlas>;
  /** In the order of the atlas. */
  sprites: (HTMLImageElement | null)[];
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
  ball: { screen: BallScreen; caps: CapPass } | null;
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
  return {
    atlas: atlas ?? { images: [], frames: new Map() },
    sprites,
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

  constructor(options: WorldViewOptions) {
    this.#options = options;
    const { element, source } = options;
    this.#planet = source.id;
    this.#camera = this.#isBall
      ? new BallCamera(startView(source.world))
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
          }
        : null,
    };
  }

  #frame(nowMs: number): void {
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
    if (!farewell) {
      this.#input?.update(elapsedMs);
      if (this.#camera instanceof BallCamera) {
        this.#camera.isCalm = this.#options.settings().calmEffects;
        this.#camera.update(elapsedMs);
      }
      // The camera may have moved under a still pointer.
      this.#updateHover();
      tools.refresh();
    }

    const { isAfar, zoom, projection } = this.#camera;
    const now = this.#buildings.now();
    // A ball shows itself from afar.
    const isElsewhere = isAfar && !this.#isBall;
    if (isElsewhere || farewell) this.#showFar(nowMs, farewell);
    else this.#far.hide();
    let heard = NOTHING_HEARD;
    // During a farewell, the planet comes into view over the ground.
    if (!isElsewhere && (farewell?.zoom ?? 0) < 1) {
      this.#stage.draw((onGpu) => {
        const { brushes } = onGpu;
        brushes.begin(projection);
        const inView = this.#buildings.add(brushes, projection, now);
        if (!isAfar) heard = inView;
        this.#overlay.add(brushes, zoom);
        this.#draw(onGpu, planet, projection);
      });
    }
    if (farewell) this.#sound.farewell(farewell);
    else this.#sound.hum(now.passed > 0, heard, zoom);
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
    const light: BallLight = {
      air: AIR[this.#options.source.scenery],
      shinesFrom: null,
      isLitLater: true,
    };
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

  #updateHover(): void {
    const { source, tools } = this.#options;
    const pointer = this.#input?.pointer;
    const { isAfar } = this.#camera;
    if (this.#isBall) tools.setAfar(isAfar);
    if (!pointer || (isAfar && !this.#isBall)) {
      tools.hover(null);
      return;
    }
    const at = this.#camera.toWorld(pointer.x, pointer.y);
    if (!at) {
      tools.hover(null);
      return;
    }
    const { grid, terrainAt } = source.world;
    const x = grid.column(Math.floor(at.x / TILE_SIZE));
    const y = Math.floor(at.y / TILE_SIZE);
    tools.hover(terrainAt(x, y) === null ? null : { x, y });
  }
}
