import { TILE_SIZE } from '../shared/grid';
import type { PlanetId } from '../shared/planet';
import { Brushes } from './brushes';
import { BuildingsView } from './buildingsView';
import { WorldCamera, type View } from './camera';
import { COLORS, hex } from './colors';
import { FarView } from './farView';
import type { FarewellPicture } from './farewell';
import { load, readImage, readJson } from './files';
import { Dark } from './fog';
import { CORRUPTION_SHEET, ORE_SHEET, SHEETS } from './ground';
import { WorldInput } from './input';
import { Overlay } from './overlay';
import { addEdge, edgeRadius } from './planetEdge';
import { PlanetGround } from './planetGround';
import { readAtlas } from './render/atlas';
import type { Context, Texture } from './render/context';
import { GroundPass } from './render/groundPass';
import { canvasSize, type FlatView } from './render/projection';
import { Shapes } from './render/shapes';
import type { Scenery } from './scenery';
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
  readonly #camera: WorldCamera;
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
    this.#camera = new WorldCamera(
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
    const texture = (image: HTMLImageElement | null, smaller: number) =>
      image ? context.texture(image, smaller) : context.texture(new ImageData(1, 1), 0);
    // Without the atlas there are none, but the shaders need one.
    const sheets = (sprites.length > 0 ? sprites : [null]).map((image) =>
      texture(image, SMALLER_SPRITES),
    );
    return {
      context,
      sheets: new Map(
        [...ground].map(([file, image]) => [file, texture(image, SMALLER[file] ?? 0)]),
      ),
      ground: new GroundPass(context),
      brushes: new Brushes(context, atlas.frames, sheets),
      planets: new Map(),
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
    this.#camera.resize(width, height);
    const farewell = this.#options.farewell();
    if (!farewell) {
      this.#input?.update(elapsedMs);
      // The camera may have moved under a still pointer.
      this.#updateHover();
      tools.refresh();
    }

    const { isAfar, zoom } = this.#camera;
    const now = this.#buildings.now();
    if (isAfar || farewell) this.#showFar(nowMs, farewell);
    else this.#far.hide();
    let heard = NOTHING_HEARD;
    // During a farewell, the planet comes into view over the ground.
    if (!isAfar && (farewell?.zoom ?? 0) < 1) {
      const projection = this.#projection(width, height);
      this.#stage.draw((onGpu) => {
        const { brushes } = onGpu;
        brushes.clear();
        heard = this.#buildings.add(brushes, projection, now);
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

  /** What the screen shows of the ground. The ratio changes when the browser zooms, for example. */
  #projection(width: number, height: number): FlatView {
    const { x: left, y: top } = this.#camera.toWorld(0, 0);
    return {
      kind: 'flat',
      left,
      top,
      zoom: this.#camera.zoom,
      width,
      height,
      ratio: devicePixelRatio,
    };
  }

  /** The planet in view. Another one is shown where the camera last was. */
  #syncPlanet(): Planet {
    const { id, world, scenery, isSeen } = this.#options.source;
    const last = this.#planets.get(this.#planet);
    if (id === this.#planet && last) return last;
    if (last) last.view = this.#camera.view;
    this.#planet = id;
    const known = this.#planets.get(id);
    const planet = known ?? {
      ground: new PlanetGround(world, scenery, isSeen),
      dark: new Dark(world),
      view: startView(world),
    };
    this.#planets.set(id, planet);
    this.#camera.show(planet.view);
    return planet;
  }

  #draw(onGpu: OnGpu, { ground, dark }: Planet, projection: FlatView): void {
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
    const space = hex(COLORS.iron);
    gl.clearColor((space >> 16) / 255, ((space >> 8) & 0xff) / 255, (space & 0xff) / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const layers = ground.layers.flatMap(({ sheet, tiles }) => {
      const texture = onGpu.sheets.get(sheet);
      return texture ? [{ sheet: texture, tiles }] : [];
    });
    onGpu.ground.draw(layers, projection);
    planet.edge.draw(projection);
    onGpu.brushes.draw(projection, planet.dark);
  }

  /** What only this planet needs. */
  #planetOnGpu({ context, planets }: OnGpu, dark: Dark) {
    const { id, world, scenery } = this.#options.source;
    const known = planets.get(id);
    if (known) return known;
    const edge = new Shapes(context);
    addEdge(edge, world, scenery);
    const made = { edge, dark: context.texture(dark.picture, 0) };
    planets.set(id, made);
    return made;
  }

  #updateHover(): void {
    const { source, tools } = this.#options;
    const pointer = this.#input?.pointer;
    if (!pointer || this.#camera.isAfar) {
      tools.hover(null);
      return;
    }
    const at = this.#camera.toWorld(pointer.x, pointer.y);
    const { grid, terrainAt } = source.world;
    const x = grid.column(Math.floor(at.x / TILE_SIZE));
    const y = Math.floor(at.y / TILE_SIZE);
    tools.hover(terrainAt(x, y) === null ? null : { x, y });
  }
}
