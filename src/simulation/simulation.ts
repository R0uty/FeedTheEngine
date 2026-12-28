import { BUILDINGS, STARTING_STOCK } from '../data/buildings';
import {
  corruptionReach,
  feedPercent,
  fuelPercent,
  insightLeft,
  isBuildingOpen,
  isRecipeOpen,
  speedPercent,
  type Progress,
} from '../data/progression';
import { extractionRecipe, RECIPES } from '../data/recipes';
import { TECHNOLOGIES } from '../data/technologies';
import {
  isDemonType,
  isMachineType,
  MACHINE_TYPES,
  type Placement,
  type PowerKind,
} from '../shared/building';
import type { EngineProgress, Inspection, ItemCount, ItemRate, PowerSummary } from '../shared/hud';
import type { GuideStep } from '../shared/guide';
import { addItems, itemEntries, type ItemCounts } from '../shared/items';
import { isTechnologyId } from '../shared/technology';
import { generateWorld, type WorldMap } from '../world/generateWorld';
import { checkPlacements, footprint, placementCost, type PlacementCheck } from '../world/placement';
import { contentsOf } from './contents';
import { Ground, stepCorruption, type Doing } from './corruption';
import { advanceEngine, engineProgress } from './engine';
import { nextStep } from './guide';
import { inspectBuilding, toList } from './inspect';
import { LogisticsNetwork } from './logistics';
import { stepDemon, stepMachine } from './machines';
import { PowerGrid, type PowerLine } from './power';
import { RateMeter } from './rates';
import type { BuildingState, CoreState, EngineState, MachineState, State } from './state';

export type Command =
  /** Places all of the list or, if any of it is not possible, nothing. */
  | { type: 'place_buildings'; placements: readonly Placement[] }
  | { type: 'remove_building'; id: number }
  | { type: 'set_enabled'; id: number; enabled: boolean }
  /** Only for machines whose recipe the player chooses. */
  | { type: 'set_recipe'; id: number; recipeId: string }
  /** Buys a technology with Insight. */
  | { type: 'research'; technologyId: string };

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
        | 'not_enough_insight';
    };

type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

/** The state as everyone outside the simulation sees it. */
export type SimulationState = DeepReadonly<State>;
export type Building = DeepReadonly<BuildingState>;
export type Conveyor = Extract<Building, { type: 'conveyor' }>;

interface QueuedCommand {
  command: Command;
  onResult: ((result: CommandResult) => void) | undefined;
}

export class Simulation {
  readonly world: WorldMap;
  readonly #state: State;
  #queue: QueuedCommand[] = [];

  // Derived from the state and never saved.
  readonly #byId = new Map<number, BuildingState>();
  readonly #byTile = new Map<number, BuildingState>();
  readonly #engine: EngineState;
  readonly #core: CoreState;
  readonly #meter = new RateMeter();
  #network: LogisticsNetwork | null = null;
  #power: PowerGrid | null = null;
  #revision = 0;

  /** Starts a new game from a seed, or continues from a state. */
  constructor(from: number | SimulationState) {
    const seed = typeof from === 'number' ? from : from.seed;
    this.world = generateWorld(seed);
    this.#state =
      typeof from === 'number' ? newState(seed, this.world) : (structuredClone(from) as State);
    for (const building of this.#state.buildings) this.#index(building);
    const engine = this.#state.buildings.find((building) => building.type === 'engine');
    const core = this.#state.buildings.find((building) => building.type === 'core');
    if (!engine || !core) throw new Error('The state has no Engine or no Core');
    this.#engine = engine;
    this.#core = core;
    this.#meter.watch(this.#state, this.#core.stock);
  }

  get state(): SimulationState {
    return this.#state;
  }

  /** Rises whenever a building is placed, turned or removed. */
  get revision(): number {
    return this.#revision;
  }

  get engineProgress(): EngineProgress {
    return engineProgress(this.#engine);
  }

  /** Completed stages and bought technologies. They decide what the player may use. */
  get progress(): Progress {
    return { stage: this.#engine.stage, technologies: this.#state.technologies };
  }

  /** What is left to spend on technologies. */
  get insight(): number {
    return insightLeft(this.progress);
  }

  /** What a player who wants advice should do next. */
  get guide(): GuideStep {
    const { ground } = this;
    return nextStep({
      state: this.#state,
      world: this.world,
      engine: this.#engine,
      core: this.#core,
      progress: this.progress,
      insight: this.insight,
      power: this.power,
      lastMinute: (item) => this.#meter.lastMinute(item),
      powerOf: (id) => this.powerOf(id),
      groundPercent: (building) => ground.percentFor(building),
      buildingAt: (x, y) => this.#at(x, y),
      isTravelling: (item, to) => this.#links.isTravelling(item, to),
      isLinked: (item, to) => this.#links.isLinked(item, to),
    });
  }

  /** What the Core holds. */
  get stock(): ItemCount[] {
    return toList(this.#core.stock);
  }

  get rates(): ItemRate[] {
    return this.#meter.rates;
  }

  /** All networks of a kind together, or `null` while there is none. */
  get power(): Record<PowerKind, PowerSummary | null> {
    return { normal: this.#grid.summary('normal'), infernal: this.#grid.summary('infernal') };
  }

  /** Whether a generator burns fuel now. It rests while nobody needs its power. */
  isDelivering(id: number): boolean {
    return this.#grid.isDelivering(id);
  }

  /** How well a building is supplied with power, from 0 to 1000. 0 without a network. */
  powerOf(id: number): number {
    const building = this.#byId.get(id);
    return building ? this.#grid.satisfaction(building) : 0;
  }

  /** Pairs of connected poles. */
  get powerLines(): readonly DeepReadonly<PowerLine>[] {
    return this.#grid.lines;
  }

  buildingAt = (x: number, y: number): Building | undefined => this.#at(x, y);

  buildingById(id: number): Building | undefined {
    return this.#byId.get(id);
  }

  inspect(id: number): Inspection | null {
    const building = this.#byId.get(id);
    return building ? inspectBuilding(building, this.#links, this.#grid, this.ground) : null;
  }

  /** What lies on the ground now. Ask once for many tiles. */
  get ground(): Ground {
    const { buildings, corruption } = this.#state;
    if (corruption.length === 0) return new Ground([], []);
    const holds = (building: BuildingState) =>
      building.type === 'ward' && this.#grid.satisfaction(building) > 0;
    return new Ground(corruption, buildings.filter(holds));
  }

  /** How far each item on a conveyor moved in the last tick, in order. For smooth drawing. */
  itemMovement(conveyorId: number): readonly number[] {
    return this.#links.belt(conveyorId)?.moved ?? [];
  }

  /** What `place_buildings` would answer now, for previews. */
  checkPlacements(placements: readonly Placement[]): PlacementCheck {
    const { progress } = this;
    return checkPlacements(
      this.world,
      this.buildingAt,
      this.#core.stock,
      {
        building: (type) => isBuildingOpen(type, progress),
        recipe: (recipeId) => isRecipeOpen(recipeId, progress),
      },
      placements,
    );
  }

  /** What `place_buildings` would take from the Core. Negative where a refund is higher. */
  placementCost(placements: readonly Placement[]): ItemCounts {
    return placementCost(this.buildingAt, placements);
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
    if (queue.length > 0) this.#grid.forget();
  }

  /** The order of steps is part of the rules: docs/SIMULATION.md. */
  tick(): void {
    this.applyCommands();
    const { buildings, statistics } = this.#state;
    const ground = this.ground;
    const powerOf = this.#grid.step(statistics);
    const { progress } = this;
    const lasts = feedPercent(progress);
    const demons: [MachineState, Doing][] = [];
    const speed = new Map(MACHINE_TYPES.map((type) => [type, speedPercent(type, progress)]));
    for (const building of buildings) {
      if (!isMachine(building)) continue;
      const percent = (speed.get(building.type) ?? 100) * ground.percentFor(building);
      const work = Math.floor((powerOf(building) * percent) / 10_000);
      if (isDemonType(building.type))
        demons.push([building, stepDemon(building, statistics, work, lasts)]);
      else stepMachine(building, statistics, work);
    }
    stepCorruption(this.#state.corruption, demons, corruptionReach(progress));
    this.#links.step(statistics);
    advanceEngine(this.#engine);
    this.#state.tick += 1;
    this.#grid.forget();
    this.#meter.watch(this.#state, this.#core.stock);
  }

  get #links(): LogisticsNetwork {
    this.#network ??= new LogisticsNetwork(this.#state.buildings, (x, y) => this.#at(x, y));
    return this.#network;
  }

  get #grid(): PowerGrid {
    this.#power ??= new PowerGrid(
      this.#state.buildings,
      (x, y) => this.#at(x, y),
      (item) => fuelPercent(item, this.progress),
    );
    return this.#power;
  }

  #apply(command: Command): CommandResult {
    switch (command.type) {
      case 'place_buildings': {
        const check = this.checkPlacements(command.placements);
        if (!check.ok) return check;
        for (const [item, count] of itemEntries(this.placementCost(command.placements)))
          addItems(this.#core.stock, item, -count);
        command.placements.forEach((placement) => this.#place(placement));
        return check;
      }
      case 'remove_building': {
        const building = this.#byId.get(command.id);
        if (!building) return { ok: false, reason: 'not_found' };
        if (building === this.#engine || building === this.#core)
          return { ok: false, reason: 'not_removable' };
        for (const [item, count] of itemEntries(BUILDINGS[building.type].cost))
          addItems(this.#core.stock, item, count);
        this.#remove(building);
        return { ok: true };
      }
      case 'set_enabled': {
        const building = this.#byId.get(command.id);
        if (!building) return { ok: false, reason: 'not_found' };
        if (!isMachine(building)) return { ok: false, reason: 'not_a_machine' };
        if (isDemonType(building.type)) return { ok: false, reason: 'not_switchable' };
        building.enabled = command.enabled;
        return { ok: true };
      }
      case 'set_recipe': {
        const building = this.#byId.get(command.id);
        if (!building) return { ok: false, reason: 'not_found' };
        if (!isMachine(building)) return { ok: false, reason: 'not_a_machine' };
        const { recipeId } = command;
        const chosenByPlayer = BUILDINGS[building.type].machine?.recipeFrom === 'player';
        if (!chosenByPlayer || RECIPES[recipeId]?.machine !== building.type)
          return { ok: false, reason: 'wrong_recipe' };
        if (!isRecipeOpen(recipeId, this.progress)) return { ok: false, reason: 'locked' };
        if (building.recipeId === recipeId) return { ok: true };
        this.#returnContents(building);
        Object.assign(building, {
          recipeId,
          crafting: false,
          progress: 0,
          input: {},
          output: {},
        } satisfies Partial<MachineState>);
        return { ok: true };
      }
      case 'research': {
        const { technologyId } = command;
        const { technologies } = this.#state;
        if (!isTechnologyId(technologyId)) return { ok: false, reason: 'not_found' };
        if (technologies.includes(technologyId)) return { ok: false, reason: 'already_known' };
        if (TECHNOLOGIES[technologyId].insight > this.insight)
          return { ok: false, reason: 'not_enough_insight' };
        technologies.push(technologyId);
        return { ok: true };
      }
    }
  }

  #place(placement: Placement): void {
    const existing = this.#at(placement.x, placement.y);
    if (existing?.type === placement.type) {
      existing.rotation = placement.rotation;
    } else {
      // Only transport on transport gets this far with something in the way.
      if (existing) this.#remove(existing);
      const building = this.#create(placement);
      this.#state.buildings.push(building);
      this.#index(building);
    }
    this.#changed();
  }

  #create({ type, x, y, rotation }: Placement): BuildingState {
    const base = { id: this.#state.nextId++, x, y, rotation };
    switch (type) {
      case 'conveyor':
        return { ...base, type, items: [], nextInput: 0 };
      case 'splitter':
        return { ...base, type, item: null, nextOutput: 0 };
      case 'junction':
        return { ...base, type, lanes: [null, null] };
      case 'storage':
        return { ...base, type, items: [] };
      case 'generator':
      case 'infernal_generator':
        return { ...base, type, fuel: {}, energy: 0 };
      case 'power_pole':
      case 'infernal_pole':
      case 'ward':
        return { ...base, type };
      default: {
        const deposit =
          BUILDINGS[type].machine?.recipeFrom === 'deposit' ? this.world.depositAt(x, y) : null;
        return {
          ...base,
          type,
          enabled: true,
          recipeId: deposit && extractionRecipe(type, deposit),
          crafting: false,
          progress: 0,
          input: {},
          output: {},
          ...(isDemonType(type) && { feed: { items: {}, left: 0 } }),
        };
      }
    }
  }

  #returnContents(building: BuildingState): void {
    for (const [item, count] of contentsOf(building)) addItems(this.#core.stock, item, count);
  }

  /** Takes a building off the map. Its contents go to the Core; its cost is up to the caller. */
  #remove(building: BuildingState): void {
    this.#returnContents(building);
    this.#state.buildings.splice(this.#state.buildings.indexOf(building), 1);
    this.#byId.delete(building.id);
    for (const { x, y } of footprint(building)) this.#byTile.delete(this.#tileKey(x, y));
    this.#changed();
  }

  #changed(): void {
    this.#revision += 1;
    this.#network = null;
    this.#power = null;
  }

  #at(x: number, y: number): BuildingState | undefined {
    if (this.world.terrainAt(x, y) === null) return undefined;
    return this.#byTile.get(this.#tileKey(x, y));
  }

  #index(building: BuildingState): void {
    this.#byId.set(building.id, building);
    for (const { x, y } of footprint(building)) this.#byTile.set(this.#tileKey(x, y), building);
  }

  #tileKey(x: number, y: number): number {
    return y * this.world.size + x;
  }
}

function isMachine(building: BuildingState): building is MachineState {
  return isMachineType(building.type);
}

function newState(seed: number, world: WorldMap): State {
  const engine: EngineState = {
    id: 1,
    type: 'engine',
    ...world.engineSite,
    rotation: 0,
    stage: 0,
    delivered: {},
    totals: {},
  };
  const core: CoreState = {
    id: 2,
    type: 'core',
    ...world.coreSite,
    rotation: 0,
    stock: { ...STARTING_STOCK },
  };
  return {
    tick: 0,
    seed,
    nextId: 3,
    buildings: [engine, core],
    technologies: [],
    statistics: { extracted: {}, crafted: {}, consumed: {}, delivered: {} },
    corruption: [],
  };
}
