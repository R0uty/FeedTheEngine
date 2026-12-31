import { BUILDINGS, STARTING_STOCK } from '../data/buildings';
import { ENGINE_STAGES } from '../data/engine';
import { PLACES } from '../data/journey';
import { LANDING_STOCK } from '../data/planets';
import { bargeLoad, isRecipeOpen, type Progress } from '../data/progression';
import { RECIPES } from '../data/recipes';
import {
  isBuildableType,
  isDemonType,
  type Placement,
  type PowerKind,
  type Tile,
} from '../shared/building';
import type { EngineProgress, Inspection, ItemCount, ItemRate, PowerSummary } from '../shared/hud';
import type { GuideStep } from '../shared/guide';
import { addItems, itemEntries, type ItemCounts } from '../shared/items';
import type { RuleSet } from '../shared/journey';
import type { Ground as PlanetGround, PlanetId } from '../shared/planet';
import { isTechnologyId } from '../shared/technology';
import { lookOf } from '../world/character';
import { generateWorld, type WorldMap } from '../world/generateWorld';
import type { PlacementCheck } from '../world/placement';
import { firstSight } from '../world/sight';
import { systemAround } from '../world/system';
import { burnTrip, isFuelled, isPad, stepBarge } from './barges';
import type { Ground } from './corruption';
import {
  choiceProblem,
  depart,
  departureProblem,
  newPlanet,
  overload,
  placeProblem,
  type ChoiceProblem,
  type DepartureProblem,
  type LandingProblem,
} from './departure';
import { advanceEngine, engineProgress } from './engine';
import type { Abroad } from './expedition';
import type { FieldsView } from './fields';
import { nextStep } from './guide';
import { isMachine, Planet } from './planet';
import type { PowerLine } from './power';
import { RateMeter } from './rates';
import { Research } from './research';
import type {
  BuildingState,
  EngineState,
  MachineState,
  PlanetState,
  State,
  Statistics,
} from './state';

export type Command =
  /** Places all of the list or, if any of it is not possible, nothing. At home unless said otherwise. */
  | { type: 'place_buildings'; placements: readonly Placement[]; planet?: PlanetId }
  | { type: 'remove_building'; id: number }
  /** Starts the second planet from a Barge Pad at home. */
  | { type: 'land'; id: number }
  | { type: 'set_enabled'; id: number; enabled: boolean }
  /** Only for machines whose recipe the player chooses. */
  | { type: 'set_recipe'; id: number; recipeId: string }
  /** Has all Labs work on a technology from now on. */
  | { type: 'research'; technologyId: string }
  /** Starts the countdown after which the planet is left through its Gate. */
  | { type: 'overload' }
  /** Goes to that planet of the system, once the countdown is over. With a place, the Engine lands there on a belt. */
  | { type: 'choose_planet'; planet: number; at?: Tile };

export type CommandResult =
  | PlacementCheck
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'not_removable'
        | 'not_a_machine'
        | 'not_switchable'
        | 'wrong_recipe'
        | 'locked'
        | 'already_known'
        | 'not_a_pad'
        | 'no_fuel'
        | 'already_landed'
        | DepartureProblem
        | ChoiceProblem
        | LandingProblem;
    };

type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

/** The state as everyone outside the simulation sees it. */
export type SimulationState = DeepReadonly<State>;
export type Building = DeepReadonly<BuildingState>;
export type Conveyor = Extract<Building, { type: 'conveyor' }>;

/** One planet as everyone outside the simulation sees it. */
export interface PlanetView extends Pick<
  Planet,
  | 'id'
  | 'world'
  | 'revision'
  | 'stock'
  | 'power'
  | 'ground'
  | 'inspect'
  | 'isDelivering'
  | 'isWarm'
  | 'isSeen'
  | 'sightRevision'
  | 'search'
  | 'warmth'
  | 'powerOf'
  | 'itemMovement'
  | 'checkPlacements'
  | 'placementCost'
> {
  readonly state: DeepReadonly<PlanetState>;
  /** What is left of the ore. `null` under linked rules, where it never runs out. */
  readonly fields: FieldsView | null;
  readonly powerLines: readonly DeepReadonly<PowerLine>[];
  buildingAt(x: number, y: number): Building | undefined;
  buildingById(id: number): Building | undefined;
}

interface QueuedCommand {
  command: Command;
  onResult: ((result: CommandResult) => void) | undefined;
}

/**
 * The whole game. What concerns a map is asked of its planet; without one named, the answers here are
 * those of the home planet.
 */
export class Simulation {
  // `#settle` sets them, and sets them anew whenever a planet is left.
  #state!: State;
  readonly #planets = new Map<PlanetId, Planet>();
  #home!: Planet;
  #engine!: EngineState;
  #research!: Research;
  #meter!: RateMeter;
  #queue: QueuedCommand[] = [];

  /**
   * Starts a new game, or continues from a state. A number alone is the seed of a square map, which
   * no player gets any more, but tests and benchmarks know their way on.
   */
  constructor(from: number | PlanetGround | SimulationState) {
    const start: PlanetGround | SimulationState =
      typeof from === 'number' ? { seed: from, map: 'square' } : from;
    this.#settle('planets' in start ? (structuredClone(start) as State) : newState(start));
  }

  /** Goes on from a state, with nothing left of an earlier one. */
  #settle(state: State): void {
    this.#state = state;
    this.#planets.clear();
    this.#research = new Research(state, this.#rules, () =>
      [...this.#planets.values()].flatMap(({ labs }) => labs),
    );
    this.#home = this.#open('home', state.planets.home);
    if (state.planets.frozen) this.#open('frozen', state.planets.frozen);
    const { engine } = this.#home;
    if (!engine) throw new Error('The state has no Engine');
    this.#engine = engine;
    this.#meter = new RateMeter();
    this.#meter.watch(state, this.#home.core.stock);
  }

  /** From the state alone, as the planets need it before there is an Engine to ask for progress. */
  get #rules(): RuleSet {
    return this.#state.journey ? 'journey' : 'linked';
  }

  get state(): SimulationState {
    return this.#state;
  }

  /** `undefined` until the player has landed there. */
  planet(id: PlanetId): PlanetView | undefined {
    return this.#planets.get(id);
  }

  get world(): WorldMap {
    return this.#home.world;
  }

  get revision(): number {
    return this.#home.revision;
  }

  get stock(): ItemCount[] {
    return this.#home.stock;
  }

  get power(): Record<PowerKind, PowerSummary | null> {
    return this.#home.power;
  }

  get powerLines(): PlanetView['powerLines'] {
    return this.#home.powerLines;
  }

  get ground(): Ground {
    return this.#home.ground;
  }

  get fields(): FieldsView | null {
    return this.#home.fields;
  }

  buildingAt = (x: number, y: number): Building | undefined => this.#home.buildingAt(x, y);

  isSeen = (x: number, y: number): boolean => this.#home.isSeen(x, y);

  checkPlacements(placements: readonly Placement[]): PlacementCheck {
    return this.#home.checkPlacements(placements);
  }

  placementCost(placements: readonly Placement[]): ItemCounts {
    return this.#home.placementCost(placements);
  }

  // Buildings are found by ID on whichever planet they stand.

  buildingById(id: number): Building | undefined {
    return this.#planetOf(id)?.buildingById(id);
  }

  inspect(id: number): Inspection | null {
    const inspection = this.#planetOf(id)?.inspect(id) ?? null;
    if (inspection?.kind !== 'pad' || this.#planets.has('frozen')) return inspection;
    return { ...inspection, landing: this.#landingProblem(id) ?? 'ready' };
  }

  isDelivering(id: number): boolean {
    return this.#planetOf(id)?.isDelivering(id) ?? false;
  }

  powerOf(id: number): number {
    return this.#planetOf(id)?.powerOf(id) ?? 0;
  }

  itemMovement(id: number): readonly number[] {
    return this.#planetOf(id)?.itemMovement(id) ?? [];
  }

  get engineProgress(): EngineProgress {
    return engineProgress(this.#engine, this.progress.place);
  }

  /** Completed stages and known technologies. They decide what the player may use. */
  get progress(): Progress {
    const { technologies, journey } = this.#state;
    return { stage: this.#engine.stage, technologies, place: journey?.place ?? null };
  }

  /** Whether the Engine can be overloaded, and the ticks that are left once it was. */
  get departure(): {
    readonly problem: DepartureProblem | null;
    readonly countdown: number | null;
  } {
    return {
      problem: departureProblem(this.#state, this.#home.core.stock),
      countdown: this.#state.journey?.countdown ?? null,
    };
  }

  /** Whether the countdown is over. Time stands still until the player chooses the next planet. */
  get isLeaving(): boolean {
    return this.#state.journey?.countdown === 0;
  }

  /** What a player who wants advice should do next. */
  get guide(): GuideStep {
    const home = this.#home;
    const { ground } = home;
    return nextStep({
      state: this.#state,
      world: home.world,
      engine: this.#engine,
      core: home.core,
      progress: this.progress,
      power: home.power,
      lastMinute: (item) => this.#meter.lastMinute(item),
      powerOf: (id) => home.powerOf(id),
      groundPercent: (building) => ground.percentFor(building),
      buildingAt: home.buildingAt,
      isTravelling: (item, to) => home.isTravelling(item, to),
      isLinked: (item, to) => home.isLinked(item, to),
      jam: home.jam,
      gateBlocker: () => home.gateBlocker(),
      fields: home.fields,
      search: home.search,
      abroad: this.#abroad,
    });
  }

  get #abroad(): Abroad | null {
    const planet = this.#planets.get('frozen');
    if (!planet) return null;
    const { state, world, core, warmth } = planet;
    return {
      state,
      world,
      core,
      power: planet.power.normal,
      powerOf: (id) => planet.powerOf(id),
      isWarm: (building) => warmth?.covers(building) ?? true,
      isTravelling: (item, to) => planet.isTravelling(item, to),
      isLinked: (item, to) => planet.isLinked(item, to),
      jam: planet.jam,
      search: planet.search,
    };
  }

  /** Over all planets. */
  get rates(): ItemRate[] {
    return this.#meter.rates;
  }

  enqueue(command: Command, onResult?: (result: CommandResult) => void): void {
    this.#queue.push({ command, onResult });
  }

  /** Applies queued commands without advancing time. While paused, this is the only step that runs. */
  applyCommands(): void {
    const queue = this.#queue;
    this.#queue = [];
    for (const { command, onResult } of queue) {
      const result = this.#apply(command);
      onResult?.(result);
    }
    if (queue.length > 0) this.#forget();
  }

  /** The order of steps is part of the rules: docs/SIMULATION.md. */
  tick(): void {
    const wasLeaving = this.isLeaving;
    this.applyCommands();
    // Choosing the next planet takes the whole tick.
    if (wasLeaving) return;
    for (const planet of this.#planets.values()) planet.step(this.#state.statistics);
    this.#learn();
    this.#stepBarges();
    advanceEngine(this.#engine);
    const { journey } = this.#state;
    if (journey?.countdown) journey.countdown -= 1;
    this.#state.tick += 1;
    this.#forget();
    this.#meter.watch(this.#state, this.#home.core.stock);
  }

  #learn(): void {
    if (this.#research.learn()) for (const planet of this.#planets.values()) planet.learn();
  }

  #open(id: PlanetId, state: PlanetState): Planet {
    const { seed, map, landing, journey } = this.#state;
    const kind = journey?.system.planets[journey.planet]?.kind;
    const world = generateWorld(seed, id, map, kind, landing ?? undefined);
    const planet = new Planet(
      id,
      world,
      state,
      () => this.progress,
      this.#rules,
      this.#state.technologies,
      this.#research,
    );
    this.#planets.set(id, planet);
    return planet;
  }

  #landingProblem(padId: number): 'no_fuel' | 'cannot_afford' | null {
    const pad = this.#home.buildingById(padId);
    if (!pad || !isPad(pad) || !isFuelled(pad)) return 'no_fuel';
    // What a new game starts with stays, or home could be left without the means to go on.
    const stock = this.#home.core.stock;
    const needed: ItemCounts = { ...LANDING_STOCK };
    for (const [item, count] of itemEntries(STARTING_STOCK)) addItems(needed, item, count);
    const lacks = itemEntries(needed).some(([item, count]) => (stock[item] ?? 0) < count);
    return lacks ? 'cannot_afford' : null;
  }

  #land(padId: number): void {
    const pad = this.#home.buildingById(padId);
    if (!pad || !isPad(pad)) return;
    burnTrip(pad, this.#state.statistics);
    for (const [item, count] of itemEntries(LANDING_STOCK))
      addItems(this.#home.core.stock, item, -count);
    const world = generateWorld(this.#state.seed, 'frozen', this.#state.map);
    const { engineSite, coreSite, padSite } = world;
    if (!padSite) throw new Error('No place to land');
    const newId = () => this.#state.nextId++;
    const buildings: BuildingState[] = [
      { id: newId(), type: 'dead_engine', ...engineSite, rotation: 0 },
      { id: newId(), type: 'core', ...coreSite, rotation: 0, stock: { ...LANDING_STOCK } },
      {
        id: newId(),
        type: 'barge_pad',
        ...padSite,
        rotation: 0,
        partner: null,
        fuel: {},
        outgoing: [],
        incoming: [],
        barge: null,
      },
    ];
    const state: PlanetState = {
      buildings,
      corruption: [],
      seen: firstSight(buildings, world),
      taken: [],
    };
    this.#state.planets.frozen = state;
    this.#open('frozen', state);
    this.#linkPads();
  }

  /** Pads without a partner find one on the other planet, the oldest first. */
  #linkPads(): void {
    const [here, there] = (['home', 'frozen'] as const).map(
      (id) => this.#planets.get(id)?.state.buildings.filter(isPad) ?? [],
    );
    const all = [...(here ?? []), ...(there ?? [])];
    for (const pad of all) if (!all.some(({ id }) => id === pad.partner)) pad.partner = null;
    const free = there?.filter(({ partner }) => partner === null) ?? [];
    for (const pad of here ?? []) {
      if (pad.partner !== null) continue;
      const partner = free.shift();
      if (!partner) return;
      [pad.partner, partner.partner] = [partner.id, pad.id];
    }
  }

  #stepBarges(): void {
    const load = bargeLoad(this.progress);
    for (const pad of this.#home.state.buildings) {
      if (!isPad(pad)) continue;
      const partner =
        pad.partner === null ? undefined : this.#planets.get('frozen')?.buildingById(pad.partner);
      stepBarge(pad, partner && isPad(partner) ? partner : undefined, load, this.#state.statistics);
    }
  }

  #forget(): void {
    for (const planet of this.#planets.values()) planet.forget();
  }

  #planetOf(id: number): Planet | undefined {
    return [...this.#planets.values()].find((planet) => planet.buildingById(id));
  }

  #apply(command: Command): CommandResult {
    if (command.type === 'choose_planet') {
      const problem = choiceProblem(this.#state, command.planet, command.at);
      if (problem) return { ok: false, reason: problem };
      this.#settle(depart(this.#state, command.planet, command.at));
      return { ok: true };
    }
    if (this.isLeaving) return { ok: false, reason: 'already_leaving' };
    switch (command.type) {
      case 'overload': {
        const { problem } = this.departure;
        if (problem) return { ok: false, reason: problem };
        overload(this.#state, this.#home.core.stock);
        return { ok: true };
      }
      case 'place_buildings': {
        const planet = this.#planets.get(command.planet ?? 'home');
        if (!planet) return { ok: false, reason: 'not_found' };
        const check = planet.checkPlacements(command.placements);
        if (check.ok) planet.place(command.placements, () => this.#state.nextId++);
        this.#linkPads();
        return check;
      }
      case 'remove_building': {
        const planet = this.#planetOf(command.id);
        const building = planet?.buildingById(command.id);
        if (!planet || !building) return { ok: false, reason: 'not_found' };
        const isWayOut = building.type === 'gate' && this.departure.countdown !== null;
        if (!isBuildableType(building.type) || isLandingPad(planet, building) || isWayOut)
          return { ok: false, reason: 'not_removable' };
        planet.demolish(building);
        this.#linkPads();
        return { ok: true };
      }
      case 'set_enabled': {
        const planet = this.#planetOf(command.id);
        const building = planet?.buildingById(command.id);
        if (!planet || !building) return { ok: false, reason: 'not_found' };
        if (!('enabled' in building)) return { ok: false, reason: 'not_a_machine' };
        if (isDemonType(building.type)) return { ok: false, reason: 'not_switchable' };
        building.enabled = command.enabled;
        return { ok: true };
      }
      case 'set_recipe': {
        const planet = this.#planetOf(command.id);
        const building = planet?.buildingById(command.id);
        if (!planet || !building) return { ok: false, reason: 'not_found' };
        if (!isMachine(building)) return { ok: false, reason: 'not_a_machine' };
        const { recipeId } = command;
        const chosenByPlayer = BUILDINGS[building.type].machine?.recipeFrom === 'player';
        if (!chosenByPlayer || RECIPES[recipeId]?.machine !== building.type)
          return { ok: false, reason: 'wrong_recipe' };
        if (!isRecipeOpen(recipeId, this.progress)) return { ok: false, reason: 'locked' };
        if (building.recipeId === recipeId) return { ok: true };
        planet.returnContents(building);
        Object.assign(building, {
          recipeId,
          crafting: false,
          progress: 0,
          input: {},
          output: {},
        } satisfies Partial<MachineState>);
        return { ok: true };
      }
      case 'land': {
        const building = this.buildingById(command.id);
        if (!building) return { ok: false, reason: 'not_found' };
        if (this.#planets.has('frozen')) return { ok: false, reason: 'already_landed' };
        if (building.type !== 'barge_pad') return { ok: false, reason: 'not_a_pad' };
        const problem = this.#landingProblem(command.id);
        if (problem) return { ok: false, reason: problem };
        this.#land(command.id);
        return { ok: true };
      }
      case 'research': {
        const { technologyId } = command;
        if (!isTechnologyId(technologyId)) return { ok: false, reason: 'not_found' };
        const problem = this.#research.problem(technologyId, this.progress);
        if (problem) return { ok: false, reason: problem };
        this.#research.choose(technologyId);
        this.#learn();
        return { ok: true };
      }
    }
  }
}

/** The one that came with the landing. It stays, so that home can always send help. */
function isLandingPad({ world: { padSite } }: Planet, { x, y }: BuildingState): boolean {
  return x === padSite?.x && y === padSite.y;
}

const noStatistics = (): Statistics => ({
  extracted: {},
  crafted: {},
  consumed: {},
  delivered: {},
  lost: {},
});

function newState({ seed, map, at, rules, from }: PlanetGround): State {
  const first = rules === 'journey' ? PLACES[0] : undefined;
  const stages = first ?? { from: 0, until: ENGINE_STAGES.length };
  const { system, planet } = structuredClone(from) ?? {
    system: systemAround(seed, map === 'square' ? 'cinder' : lookOf(seed)),
    planet: 0,
  };
  // It may come from a save, but nobody has left a planet of this journey yet.
  for (const entry of system.planets) entry.isGone = false;
  const chosen = system.planets[planet];
  if (chosen?.seed !== seed) throw new Error('The system has another planet there');
  if (map === 'belt') {
    if (!first) throw new Error('Only a journey can begin on a belt');
    const problem = at && placeProblem(chosen, at);
    if (problem) throw new Error(`The Engine cannot land there: ${problem}`);
  }
  const world = generateWorld(seed, 'home', map, first && chosen.kind, at);
  const home = newPlanet(world, stages, 1, { ...STARTING_STOCK });
  return {
    tick: 0,
    seed,
    map,
    landing: map === 'belt' ? { ...world.start } : null,
    look: chosen.look,
    nextId: 3,
    planets: { home, frozen: null },
    technologies: [],
    research: { chosen: null, done: {}, credit: 0 },
    statistics: noStatistics(),
    journey: first
      ? {
          place: 0,
          system,
          planet,
          countdown: null,
          arrived: 0,
          before: noStatistics(),
          left: null,
        }
      : null,
  };
}
