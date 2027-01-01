import type { Look } from '../shared/planet';
import type { BeltPlanet } from '../world/belt';
import { gridOf } from '../world/grid';
import { AIR } from './globe';
import { CORRUPTION_SHEET, FIRST_DEADLY, ORE_SHEET, scarredTiles, SHEETS } from './ground';
import { PlanetGround } from './planetGround';
import { BallScreen } from './render/ballScreen';
import { CapPass, type CapKind, type SkyColours } from './render/capPass';
import type { Context, Texture } from './render/context';
import { GroundPass, SMALLEST_GROUND } from './render/groundPass';
import { canvasSize, type BallView } from './render/projection';
import { GLOWS } from './scenery';

const GRID = gridOf('belt');

/** The files that a planet of that look is drawn from. `null` stands for one that could not be loaded. */
export type BareSheets = ReadonlyMap<string, HTMLImageElement | null>;
export const bareSheets = (look: Look): string[] => [
  SHEETS[look].ground,
  SHEETS[look].borders,
  CORRUPTION_SHEET,
];

/**
 * The ground of a planet on which nobody has landed: with lava and old corruption, but never ore, as
 * finding it is part of the game.
 */
export function bareLayers({ scars, terrainAt }: BeltPlanet, look: Look): PlanetGround['layers'] {
  const land = { grid: GRID, radius: GRID.width / 2, terrainAt, depositAt: () => null };
  const ground = new PlanetGround(land, look, () => false);
  ground.corrupt({ key: 'old', tiles: () => scarredTiles(scars, GRID) }, 0);
  return ground.layers.filter(
    ({ sheet }) => sheet !== ORE_SHEET && (sheet !== CORRUPTION_SHEET || scars.length > 0),
  );
}

/** Draws such planets as balls, one after the other, with what it keeps on the GPU. */
export class BareBall {
  readonly #context: Context;
  readonly #screen: BallScreen;
  readonly #ground: GroundPass;
  readonly #caps = new Map<CapKind, CapPass>();
  readonly #sheets = new Map<string, Texture>();

  constructor(context: Context) {
    this.#context = context;
    this.#screen = new BallScreen(context);
    this.#ground = new GroundPass(context);
  }

  /** All over a canvas that is as large as the view. */
  draw(
    { layers, look }: { layers: PlanetGround['layers']; look: Look },
    images: BareSheets,
    view: BallView,
    sky: SkyColours,
  ): void {
    const light = { air: AIR[look], shinesFrom: GLOWS[look] ? FIRST_DEADLY : null };
    const { gl } = this.#context;
    const onGpu = layers.map(({ tiles, sheet }) => ({ tiles, sheet: this.#sheet(sheet, images) }));
    const caps = this.#capsOf(GLOWS[look] ? 'molten' : 'ice');
    // Not before all is made, as that changes the viewport too.
    const { width, height } = canvasSize(view);
    gl.viewport(0, 0, width, height);
    gl.clearColor(...sky.space, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.#screen.show(view);
    this.#ground.drawOnBall(onGpu, this.#screen, view, light);
    caps.drawCaps(this.#screen, view, light);
    caps.drawSky(this.#screen, view, light, sky);
  }

  #sheet(name: string, images: BareSheets): Texture {
    const known = this.#sheets.get(name);
    if (known) return known;
    const image = images.get(name);
    const texture = this.#context.texture(
      image ?? new ImageData(1, 1),
      image ? SMALLEST_GROUND : 0,
      this.#context.isSlow,
    );
    this.#sheets.set(name, texture);
    return texture;
  }

  #capsOf(kind: CapKind): CapPass {
    const caps = this.#caps.get(kind) ?? new CapPass(this.#context, kind);
    this.#caps.set(kind, caps);
    return caps;
  }
}
