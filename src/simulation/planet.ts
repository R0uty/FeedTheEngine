import { BUILDINGS } from '../data/buildings';
import { engineReach } from '../data/kinds';
import { PLANETS } from '../data/planets';
import {
  bargeLoad,
  beaconReach,
  corruptedPercent,
  demonReach,
  emptyPercent,
  feedPercent,
  fuelPercent,
  gateCargo,
  heatTicks,
  isBuildingOpen,
  isRecipeOpen,
  orePercent,
  speedPercent,
  type Progress,
} from '../data/progression';
import { extractionRecipe } from '../data/recipes';
import {
  isDemonType,
  isMachineType,
  MACHINE_TYPES,
  type BuildingType,
  type Located,
  type Placement,
  type PowerKind,
} from '../shared/building';
import type { Inspection, ItemCount, PowerSummary } from '../shared/hud';
import { addItems, itemEntries, type ItemCounts, type ItemId } from '../shared/items';
import type { RuleSet } from '../shared/journey';
import type { PlanetId } from '../shared/planet';
import type { TechnologyId } from '../shared/technology';
import { FieldMap } from '../world/fields';
import type { WorldMap } from '../world/generateWorld';
import { checkPlacements, footprint, placementCost, type PlacementCheck } from '../world/placement';
import { Sight } from '../world/sight';
import { stepHeater, Warmth } from './cold';
import { contentsOf } from './contents';
import { Ground, middleOf, stepCorruption, type Source } from './corruption';
import { completedHere } from './engine';
import { Fields } from './fields';
import { inspectBuilding, toList } from './inspect';
import { LogisticsNetwork, type Capacities, type Destination, type Jam } from './logistics';
import { isDrill, stepDemon, stepMachine } from './machines';
import { PowerGrid, type PowerLine } from './power';
import type { Research } from './research';
import { Search, type Finding } from './search';
import type {
  Barge,
  BuildingState,
  CoreState,
  EngineState,
  LabState,
  MachineState,
  PlanetState,
  Statistics,
} from './state';

export const isMachine = (building: BuildingState): building is MachineState =>
  isMachineType(building.type);

/** One map with all that stands on it. Everything here except the state is derived and never saved. */
export class Planet {
  readonly id: PlanetId;
  readonly world: WorldMap;
  readonly state: PlanetState;
  readonly core: CoreState;
  /** What is left of the ore. `null` under linked rules, where it never runs out. */
  readonly fields: Fields | null;
  readonly #progress: () => Progress;
  readonly #research: Research;
  readonly #sight: Sight;
  readonly #byId = new Map<number, BuildingState>();
  readonly #byTile = new Map<number, BuildingState>();
  #network: LogisticsNetwork | null = null;
  #power: PowerGrid | null = null;
  #revision = 0;
  #labs: LabState[] | null = null;
  #search: Search | null = null;
  /** The revision of the fields that the search knows. */
  #searched = 0;
  /** For the power, which asks often. Known anew whenever `forget` is called. */
  #warmth: Warmth | null = null;

  constructor(
    id: PlanetId,
    world: WorldMap,
    state: PlanetState,
    progress: () => Progress,
    rules: RuleSet,
    /** As the planet is made before there is progress to ask for. */
    technologies: readonly TechnologyId[],
    research: Research,
  ) {
    this.id = id;
    this.world = world;
    this.state = state;
    this.fields =
      rules === 'journey'
        ? new Fields(new FieldMap(world), state.taken, world.kind, orePercent({ technologies }))
        : null;
    this.#research = research;
    this.#progress = progress;
    this.#sight = new Sight(state.seen, world.grid);
    for (const building of state.buildings) this.#index(building);
    const core = state.buildings.find((building) => building.type === 'core');
    if (!core) throw new Error('The state has no Core');
    this.core = core;
    this.#warmth = this.warmth;
  }

  /** Only the home planet has it. */
  get engine(): EngineState | undefined {
    return this.state.buildings.find((building) => building.type === 'engine');
  }

  /** Rises whenever a building is placed, turned or removed. */
  get revision(): number {
    return this.#revision;
  }

  /** Whether a tile was ever in sight. */
  isSeen = (x: number, y: number): boolean => this.#sight.has(x, y);

  /** Rises whenever more of the ground can be seen. */
  get sightRevision(): number {
    return this.#sight.revision;
  }

  /** Where such a building has room on a deposit of the item, as far as the player can know. */
  search = (item: ItemId, type: BuildingType): Finding => {
    const { revision = 0 } = this.fields ?? {};
    if (revision !== this.#searched) this.#search = null;
    this.#searched = revision;
    this.#search ??= new Search({
      world: this.world,
      buildings: this.state.buildings,
      isSeen: this.isSeen,
      buildingAt: this.buildingAt,
      fields: this.fields,
    });
    return this.#search.find(item, type);
  };

  get labs(): readonly LabState[] {
    return (this.#labs ??= this.state.buildings.filter(
      (building): building is LabState => building.type === 'research_lab',
    ));
  }

  /** To be called when a technology is known. */
  learn(): void {
    this.fields?.hold(orePercent(this.#progress()));
  }

  /** What the Core holds. */
  get stock(): ItemCount[] {
    return toList(this.core.stock);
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
  get powerLines(): readonly PowerLine[] {
    return this.#grid.lines;
  }

  buildingAt = (x: number, y: number): BuildingState | undefined => {
    if (this.world.terrainAt(x, y) === null) return undefined;
    return this.#byTile.get(this.world.grid.key(x, y));
  };

  buildingById(id: number): BuildingState | undefined {
    return this.#byId.get(id);
  }

  inspect(id: number): Inspection | null {
    const building = this.#byId.get(id);
    return building
      ? inspectBuilding(
          building,
          this.#links,
          this.#grid,
          this.ground,
          this.warmth,
          this.fields,
          this.#capacities,
          this.#research,
        )
      : null;
  }

  /** What lies on the ground now. Ask once for many tiles. */
  get ground(): Ground {
    return new Ground(this.state.corruption, this.world.grid, corruptedPercent(this.#progress()));
  }

  /** Where it is warm now. `null` on a planet without cold. Ask once for many buildings. */
  get warmth(): Warmth | null {
    return PLANETS[this.id].cold ? new Warmth(this.state.buildings, this.world.grid) : null;
  }

  /** Whether the cold leaves a building alone. */
  isWarm(building: Located): boolean {
    return this.warmth?.covers(building) ?? true;
  }

  /** How far each item on a conveyor moved in the last tick, in order. For smooth drawing. */
  itemMovement(conveyorId: number): readonly number[] {
    return this.#links.belt(conveyorId)?.moved ?? [];
  }

  isTravelling(item: ItemId, to: Destination): boolean {
    return this.#links.isTravelling(item, to);
  }

  isLinked(item: ItemId, to: Destination): boolean {
    return this.#links.isLinked(item, to);
  }

  /** An item that is stuck for good and holds up others. */
  get jam(): Jam | null {
    return this.#links.jam();
  }

  /** What keeps a Gate from being built up. */
  gateBlocker(): ItemId | null {
    return this.#links.gateBlocker();
  }

  /** What `place_buildings` would answer now, for previews. */
  checkPlacements(placements: readonly Placement[]): PlacementCheck {
    const progress = this.#progress();
    // Asked for a few buildings only, and then for many tiles.
    let ground: Ground | null = null;
    return checkPlacements(
      this.world,
      this.isSeen,
      this.buildingAt,
      this.core.stock,
      {
        building: (type) => isBuildingOpen(type, progress),
        recipe: (recipeId) => isRecipeOpen(recipeId, progress),
        isCorrupted: (x, y) => (ground ??= this.ground).isCorrupted(x, y),
        has: (type) => this.state.buildings.some((building) => building.type === type),
      },
      placements,
    );
  }

  /** What `place_buildings` would take from the Core. Negative where a refund is higher. */
  placementCost(placements: readonly Placement[]): ItemCounts {
    return placementCost(this.buildingAt, placements);
  }

  /** After `checkPlacements` allowed it. `newId` numbers the buildings. */
  place(placements: readonly Placement[], newId: () => number): void {
    for (const [item, count] of itemEntries(this.placementCost(placements)))
      addItems(this.core.stock, item, -count);
    for (const placement of placements) this.#place(placement, newId);
    this.#sight.uncover(placements);
    this.#search = null;
  }

  /** With a full refund. */
  demolish(building: BuildingState): void {
    for (const [item, count] of itemEntries(BUILDINGS[building.type].cost))
      addItems(this.core.stock, item, count);
    this.#remove(building);
  }

  returnContents(building: BuildingState): void {
    for (const [item, count] of contentsOf(building)) addItems(this.core.stock, item, count);
  }

  /** To be called whenever machines or fuel may have changed. */
  forget(): void {
    this.#warmth = this.warmth;
    this.#grid.forget();
  }

  /** Power, machines, corruption and logistics, in the order of docs/SIMULATION.md. */
  step(statistics: Statistics): void {
    const { buildings, corruption } = this.state;
    // As they were at the start of the tick.
    const { ground, warmth } = this;
    const powerOf = this.#grid.step(statistics);
    const progress = this.#progress();
    if (warmth)
      for (const building of buildings)
        if (building.type === 'heater') stepHeater(building, statistics, heatTicks(progress));
    const lasts = feedPercent(progress);
    const { fields } = this;
    // Old corruption never recedes, so it counts as something that always works.
    const sources: Source[] = this.world.scars.map(({ x, y, tiles }) => ({
      middle: { x, y },
      doing: 'working',
      tiles,
      lasts: true,
    }));
    const engine =
      progress.place === null
        ? undefined
        : buildings.find((building) => building.type === 'engine');
    // It always works: its reach only grows, and it stops there by itself.
    if (engine)
      sources.push({
        middle: middleOf(engine),
        doing: 'working',
        tiles: engineReach(completedHere(engine), this.world.kind),
        lasts: true,
      });
    const reach = { demon: demonReach(progress), beacon: beaconReach(progress) };
    for (const building of buildings)
      if (building.type === 'ward')
        sources.push({
          middle: middleOf(building),
          // A small shortage must not make it recede.
          doing: powerOf(building) > 0 ? 'working' : 'starving',
          tiles: reach.beacon,
        });
    const fromEmpty = emptyPercent(progress);
    const mined: [MachineState, number][] = [];
    const speed = new Map(MACHINE_TYPES.map((type) => [type, speedPercent(type, progress)]));
    for (const lab of this.labs)
      if (!warmth?.stops(lab)) {
        const work = Math.floor((powerOf(lab) * ground.percentFor(lab)) / 100);
        this.#research.step(lab, statistics, work);
      }
    for (const building of buildings) {
      if (!isMachine(building) || warmth?.stops(building)) continue;
      const percent = (speed.get(building.type) ?? 100) * ground.percentFor(building);
      let work = Math.floor((powerOf(building) * percent) / 10_000);
      let extracted: number;
      // Rounded up, so that a little is never nothing.
      if (fields?.isEmpty(building.x, building.y) && isDrill(building))
        work = Math.ceil((work * fromEmpty) / 100);
      if (isDemonType(building.type)) {
        const done = stepDemon(building, statistics, work, lasts);
        sources.push({ middle: middleOf(building), doing: done.doing, tiles: reach.demon });
        ({ extracted } = done);
      } else extracted = stepMachine(building, statistics, work);
      if (fields && extracted > 0) mined.push([building, extracted]);
    }
    // Only now, so that all machines on a field find it as it was at the start of the tick.
    for (const [{ x, y }, count] of mined) fields?.take(x, y, count);
    stepCorruption(corruption, sources, this.world.grid);
    this.#links.step(statistics);
  }

  get #links(): LogisticsNetwork {
    this.#network ??= new LogisticsNetwork(
      this.state.buildings,
      this.buildingAt,
      this.world.grid,
      () => this.#capacities,
      this.#research,
    );
    return this.#network;
  }

  get #capacities(): Capacities {
    const progress = this.#progress();
    return { load: bargeLoad(progress), cargo: gateCargo(progress) };
  }

  get #grid(): PowerGrid {
    this.#power ??= new PowerGrid(
      this.state.buildings,
      this.buildingAt,
      this.world.grid,
      (item) => fuelPercent(item, this.#progress()),
      (worker) => this.#warmth?.stops(worker) ?? false,
    );
    return this.#power;
  }

  #place(placement: Placement, newId: () => number): void {
    const existing = this.buildingAt(placement.x, placement.y);
    if (existing?.type === placement.type) {
      existing.rotation = placement.rotation;
    } else {
      // Only transport on transport gets this far with something in the way.
      if (existing) this.#remove(existing);
      const building = this.#create(placement, newId());
      this.state.buildings.push(building);
      this.#index(building);
    }
    this.#changed();
  }

  #create({ type, x, y, rotation }: Placement, id: number): BuildingState {
    const base = { id, x: this.world.grid.column(x), y, rotation };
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
      case 'heater':
        return { ...base, type, fuel: {}, left: 0 };
      case 'barge_pad': {
        const barge: Barge | null = this.id === 'home' ? { at: 'home', left: 0, cargo: [] } : null;
        return { ...base, type, partner: null, fuel: {}, outgoing: [], incoming: [], barge };
      }
      case 'gate':
        return { ...base, type, built: {}, cargo: {}, kit: {} };
      case 'research_lab':
        return { ...base, type, enabled: true, input: {}, work: null };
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

  /** Takes a building off the map. Its contents go to the Core; its cost is up to the caller. */
  #remove(building: BuildingState): void {
    this.returnContents(building);
    this.state.buildings.splice(this.state.buildings.indexOf(building), 1);
    this.#byId.delete(building.id);
    for (const { x, y } of footprint(building)) this.#byTile.delete(this.world.grid.key(x, y));
    this.#changed();
  }

  #changed(): void {
    this.#revision += 1;
    this.#labs = null;
    this.#search = null;
    this.#network = null;
    this.#power = null;
  }

  #index(building: BuildingState): void {
    this.#byId.set(building.id, building);
    for (const { x, y } of footprint(building))
      this.#byTile.set(this.world.grid.key(x, y), building);
  }
}
