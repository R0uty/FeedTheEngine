import type { Progress } from '../data/progression';
import type { PowerKind, Tile } from '../shared/building';
import type { EngineProgress } from '../shared/hud';
import type { PlanetId } from '../shared/planet';
import type { Settings } from '../shared/settings';
import type { Building } from '../simulation/simulation';
import type { WorldMap } from '../world/generateWorld';
import type { FarewellPicture } from './farewell';
import type { Scenery } from './scenery';
import type { Sound } from './sound';
import type { Tools } from './tools';

/** What the renderer may see of the simulation. */
export interface WorldSource {
  readonly world: WorldMap;
  /** Which planet this is. It may change from one frame to the next. */
  readonly id: PlanetId;
  /** What it is drawn as. */
  readonly scenery: Scenery;
  readonly buildings: readonly Building[];
  readonly tick: number;
  readonly revision: number;
  readonly engineProgress: EngineProgress;
  readonly progress: Progress;
  /** What is left of the ore. `null` where it never runs out. */
  readonly fields: { readonly revision: number; isEmpty(x: number, y: number): boolean } | null;
  /** Which tiles are corrupted now. */
  readonly ground: { readonly key: string; tiles(): Tile[] };
  buildingAt(x: number, y: number): Building | undefined;
  /** Whether a tile was ever in sight. */
  isSeen(x: number, y: number): boolean;
  /** Rises whenever more can be seen. */
  readonly sightRevision: number;
  itemMovement(conveyorId: number): readonly number[];
  powerOf(id: number): number;
  isDelivering(generatorId: number): boolean;
  isFrozen(building: Building): boolean;
  /** The barge that serves a pad. */
  bargeOf(pad: Building): Barge | null;
  readonly powerLines: readonly { kind: PowerKind; from: Tile; to: Tile }[];
}

type Barge = Readonly<{ at: 'home' | 'going' | 'there' | 'returning'; left: number }>;

export interface WorldViewOptions {
  element: HTMLElement;
  source: WorldSource;
  sound: Pick<Sound, 'play' | 'setLoops'>;
  tools: Tools;
  togglePause: () => void;
  switchPlanet: () => void;
  /** How far time has come towards the next tick, from 0 to 1. */
  tickFraction: () => number;
  settings: () => Pick<Settings, 'cameraSpeed' | 'calmEffects' | 'raised' | 'interfaceSize'>;
  /** Called once if some pictures could not be loaded and are missing in the world. */
  onPicturesMissing: () => void;
  /** Whether the planet is about to break up, which nothing can stop. */
  isCountingDown: () => boolean;
  /** The planet breaks up. `null` until then. */
  farewell: () => FarewellPicture | null;
}
