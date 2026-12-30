import { sceneryOf } from '../game/scenery';
import type { ToolWorld } from '../game/tools';
import type { WorldSource } from '../game/worldSource';
import type { Placement } from '../shared/building';
import type { PlanetId } from '../shared/planet';
import type { ViewControls } from '../shared/view';
import type {
  Building,
  Command,
  CommandResult,
  PlanetView,
  Simulation,
} from '../simulation/simulation';

/** The planet on the screen. Tools and renderer see nothing of the other one. */
export class ViewedPlanet implements ToolWorld, WorldSource, ViewControls {
  readonly #simulation: Simulation;
  readonly #switched: () => void;
  #id: PlanetId = 'home';
  #warmth: { tick: number; revision: number; now: PlanetView['warmth'] } | null = null;

  /** `switched` is called after another planet came into view. */
  constructor(simulation: Simulation, switched: () => void) {
    this.#simulation = simulation;
    this.#switched = switched;
  }

  get id(): PlanetId {
    return this.#id;
  }

  show(id: PlanetId): void {
    if (id === this.#id || !this.#simulation.planet(id)) return;
    this.#id = id;
    this.#warmth = null;
    this.#switched();
  }

  showOther(): void {
    this.show(this.#id === 'home' ? 'frozen' : 'home');
  }

  get #planet(): PlanetView {
    const planet = this.#simulation.planet(this.#id);
    if (!planet) throw new Error(`No planet ${this.#id}`);
    return planet;
  }

  get scenery() {
    return sceneryOf(this.#id, this.#simulation.state.look);
  }

  get world() {
    return this.#planet.world;
  }

  get buildings() {
    return this.#planet.state.buildings;
  }

  get tick() {
    return this.#simulation.state.tick;
  }

  get revision() {
    return this.#planet.revision;
  }

  get sightRevision() {
    return this.#planet.sightRevision;
  }

  get ground() {
    return this.#planet.ground;
  }

  get fields() {
    return this.#planet.fields;
  }

  get powerLines() {
    return this.#planet.powerLines;
  }

  get engineProgress() {
    return this.#simulation.engineProgress;
  }

  get progress() {
    return this.#simulation.progress;
  }

  get departure() {
    return this.#simulation.departure;
  }

  // As functions of their own, since the renderer passes them on.
  readonly buildingAt = (x: number, y: number) => this.#planet.buildingAt(x, y);
  readonly isSeen = (x: number, y: number) => this.#planet.isSeen(x, y);
  readonly buildingById = (id: number) => this.#planet.buildingById(id);
  readonly itemMovement = (id: number) => this.#planet.itemMovement(id);
  readonly powerOf = (id: number) => this.#planet.powerOf(id);
  readonly isDelivering = (id: number) => this.#planet.isDelivering(id);
  readonly checkPlacements = (placements: readonly Placement[]) =>
    this.#planet.checkPlacements(placements);
  readonly placementCost = (placements: readonly Placement[]) =>
    this.#planet.placementCost(placements);

  /** Whether the cold stops a building. Asked for every building in view, so it looks once a tick. */
  readonly isFrozen = (building: Building): boolean => {
    const { tick, revision } = this;
    if (this.#warmth?.tick !== tick || this.#warmth.revision !== revision)
      this.#warmth = { tick, revision, now: this.#planet.warmth };
    return this.#warmth.now?.stops(building) ?? false;
  };

  /** The barge that belongs to a pad, whichever end of the route that is. */
  readonly bargeOf = (pad: Building) => {
    if (pad.type !== 'barge_pad') return null;
    if (pad.barge) return pad.barge;
    const partner = pad.partner === null ? null : this.#simulation.buildingById(pad.partner);
    return partner?.type === 'barge_pad' ? partner.barge : null;
  };

  enqueue(command: Command, onResult?: (result: CommandResult) => void): void {
    if (command.type === 'place_buildings')
      this.#simulation.enqueue({ ...command, planet: this.#id }, onResult);
    else if (command.type === 'land')
      this.#simulation.enqueue(command, (result) => {
        onResult?.(result);
        if (result.ok) this.show('frozen');
      });
    else this.#simulation.enqueue(command, onResult);
  }
}
