import { BUILDINGS, feedOf, generatorOf, POLE_RANGE, poleKind } from '../data/buildings';
import { PARTS_PER_TILE } from '../data/corruption';
import { ENGINE_STAGES } from '../data/engine';
import { GATE, STARTER_KIT } from '../data/journey';
import { powerNeed } from '../data/power';
import {
  buildingOpenedBy,
  emptyPercent,
  gateCargo,
  isBuildingOpen,
  isRecipeOpen,
  speedPercent,
  type Progress,
} from '../data/progression';
import { RECIPES, recipesOf } from '../data/recipes';
import {
  DEMON_TYPES,
  GENERATOR_TYPES,
  isDemonType,
  isMachineType,
  POLE_TYPES,
  POWER_KINDS,
  type BuildingType,
  type DemonType,
  type PowerKind,
  type Tile,
} from '../shared/building';
import type { FieldLevel, PowerSummary } from '../shared/hud';
import { directionTo, type GuideStep, type Purpose } from '../shared/guide';
import { itemEntries, type ItemCounts, type ItemId } from '../shared/items';
import type { WorldMap } from '../world/generateWorld';
import { squaredDistance } from '../world/grid';
import { ahead } from '../world/ports';
import { middleOf } from './corruption';
import { completedHere, currentStage, engineRoomFor } from './engine';
import { Expedition, isImported, type Abroad, type AtHome } from './expedition';
import type { Fields } from './fields';
import { cargoCount, isGateBuilt, partsMissing } from './gate';
import type { Destination, Jam } from './logistics';
import { isDrill } from './machines';
import type { LastMinute } from './rates';
import { EXPLORING, type Finding } from './search';
import type {
  BuildingState,
  CoreState,
  EngineState,
  GateState,
  GeneratorState,
  MachineState,
  State,
  Statistics,
} from './state';

/** Below this many, the Core is running low on what conveyors are made of. */
const LOW = 30;
/** The Core rarely needs more than this many of an item. */
const PLENTY = 300;
/** The Core gets this many per minute, or more: a conveyor leads there. */
const STREAM = 5;
/** In minutes. A stage that takes longer needs a larger factory. */
const PATIENCE = 5;
/** Machines that get this much of their work done are busy. */
const BUSY = 0.85;
/** A field with less than one part in so many runs low. */
export const FIFTH = 5;
/** The front item of a conveyor waits here. */
const AT_THE_END = 256;

export interface GuideView {
  state: Readonly<State>;
  world: WorldMap;
  engine: Readonly<EngineState>;
  core: Readonly<CoreState>;
  progress: Progress;
  power: Readonly<Record<PowerKind, PowerSummary | null>>;
  /** `null` before a whole minute was seen, for example after loading. */
  lastMinute(item: ItemId): LastMinute | null;
  powerOf(id: number): number;
  /** The speed that the ground allows a machine. 100 is normal. */
  groundPercent(building: Readonly<BuildingState>): number;
  buildingAt(x: number, y: number): Readonly<BuildingState> | undefined;
  /** Whether conveyors carry the item to such a building now. */
  isTravelling(item: ItemId, to: Where): boolean;
  /** Whether conveyors link something that gives the item to such a building. */
  isLinked(item: ItemId, to: Where): boolean;
  /** An item that is stuck for good and holds up others. */
  jam: Jam | null;
  /** What keeps the Gate from being built up. A search, so it is only made when it matters. */
  gateBlocker(): ItemId | null;
  /** What is left of the ore. `null` under linked rules, where it never runs out. */
  fields: Fields | null;
  search(item: ItemId, type: BuildingType): Finding;
  /** The frozen planet, once the player has landed there. */
  abroad: Abroad | null;
}

type Where = Destination;

const isCore: Where = ({ type }) => type === 'core';

/** What the factory works for now: a stage of the Engine, or a Gate that is being built up. */
interface Goal {
  readonly to: 'engine' | 'gate';
  readonly is: Where;
  /** What it still lacks. */
  readonly wanted: readonly ItemId[];
  /** How many more it takes. */
  room(item: ItemId): number;
  /** Whether some has arrived. */
  had(item: ItemId): boolean;
  /** How many it got in the last minute. */
  got(last: LastMinute): number;
}

const stageGoal = (engine: Readonly<EngineState>, demand: Readonly<ItemCounts>): Goal => ({
  to: 'engine',
  is: ({ type }) => type === 'engine',
  wanted: itemEntries(demand).flatMap(([item]) => (engineRoomFor(engine, item) > 0 ? [item] : [])),
  room: (item) => engineRoomFor(engine, item),
  had: (item) => !!engine.delivered[item],
  got: ({ fed }) => fed,
});

const gateGoal = (gate: Readonly<GateState>): Goal => ({
  to: 'gate',
  is: ({ type }) => type === 'gate',
  wanted: itemEntries(GATE.cost).flatMap(([item]) => (partsMissing(gate, item) > 0 ? [item] : [])),
  room: (item) => partsMissing(gate, item),
  had: (item) => !!gate.built[item],
  got: ({ built }) => built,
});

/** Nothing to do for this item but wait. There may be something to do for another. */
const isWaiting = (step: GuideStep | null): boolean =>
  step?.kind === 'wait' || step?.kind === 'on_the_way';

/** Says what waits for more, if that is not the Engine. */
function neededFor(to: 'gate' | 'departure', step: GuideStep): GuideStep {
  if (step.kind === 'more') return { ...step, to };
  if (step.kind !== 'collect' || !step.instead) return step;
  return { ...step, instead: neededFor(to, step.instead) };
}

/**
 * The next useful step. It follows from what stands and what has been made, so it fits whatever the
 * player has done so far, in any order.
 */
export function nextStep(view: GuideView): GuideStep {
  const { state, engine, core, progress } = view;
  if (typeof state.journey?.countdown === 'number') return { kind: 'leaving' };
  const stage = currentStage(engine);
  // Only a Gate leads on from here, and not from every planet.
  if (!stage && !isBuildingOpen('gate', progress)) return { kind: 'done' };

  const blocker = stage && blockedBy(view);
  if (blocker) return { kind: 'blocked', item: blocker };
  const gate = state.planets.home.buildings.find(
    (building): building is GateState => building.type === 'gate',
  );
  const refused = !stage && gate && !isGateBuilt(gate) ? view.gateBlocker() : null;
  if (refused) return { kind: 'blocked', item: refused, to: 'gate' };
  const jammed = jammedBy(view);
  if (jammed) return jammed;

  if (tellsOfCorruption(view)) return { kind: 'corruption' };
  const chain = new Chain(view);
  if (!stage && !gate) return { kind: 'gate' };
  if (!stage && gate && isGateBuilt(gate)) {
    const kit = chain.kit();
    if (kit) return kit;
    const count = cargoCount(gate);
    const capacity = gateCargo(progress);
    return count < capacity ? { kind: 'load', count, capacity } : { kind: 'overload' };
  }
  const goal = !stage && gate ? gateGoal(gate) : stageGoal(engine, stage?.demand ?? {});
  const { wanted } = goal;
  /** Says what waits for more, if that is not the Engine. */
  const named = (step: GuideStep): GuideStep => (stage ? step : neededFor('gate', step));
  let waiting: GuideStep | null = null;
  let stalled: GuideStep | null = null;
  for (const item of wanted) {
    const step = chain.make(item);
    // While one thing is on its way, there may be something to do for the next.
    if (isWaiting(step)) waiting ??= step;
    else if (step) return named(step);
    else if (!goal.had(item)) {
      const lead = chain.lead(item, goal.to, goal.is);
      if (lead.kind === 'lead') return lead;
      waiting ??= lead;
    } else {
      const last = view.lastMinute(item);
      if (
        last &&
        goal.got(last) === 0 &&
        !view.isTravelling(item, goal.is) &&
        !chain.expedition.isShipped(item)
      )
        stalled ??= chain.stalled(item, goal.to);
    }
  }
  if (stalled) return stalled;
  const hungry = chain.demons();
  if (isWaiting(hungry)) waiting ??= hungry;
  else if (hungry) return hungry;
  for (const [item] of itemEntries(BUILDINGS.conveyor.cost)) {
    const have = core.stock[item] ?? 0;
    if (have < LOW && made(state, item) > 0 && !chain.arrives(item, isCore))
      return { kind: 'supply', item, have, needed: LOW, building: 'conveyor' };
  }
  const power = chain.power();
  if (power && (!view.fields || !isWaiting(power))) return named(power);
  waiting ??= power;
  for (const item of wanted) {
    const last = view.lastMinute(item);
    // Barges bring what they carry all at once, so what is made says more.
    const slow =
      last && goal.room(item) > (isImported(item) ? last.made : goal.got(last)) * PATIENCE;
    const step = slow ? chain.slowest(item, goal.to) : null;
    if (isWaiting(step)) waiting ??= step;
    else if (step) return named(step);
  }
  if (waiting) return waiting;
  const field = chain.field();
  if (field && !('isLast' in field)) return field;
  const [part] = wanted;
  if (!stage && gate && part)
    return {
      kind: 'build_up',
      item: part,
      have: gate.built[part] ?? 0,
      needed: GATE.cost[part] ?? 0,
    };
  // Nobody needs it, so it comes after all that somebody does.
  return field ?? { kind: suggestsLab(view) ? 'research' : 'feeding' };
}

/** In parts of a tile. So that it is told once, for half a minute, when the first ground shows around the Engine. */
const TOLD = { from: 6 * PARTS_PER_TILE, until: 8 * PARTS_PER_TILE } as const;

/** Only on the first planet: after that, the player knows that corruption makes machines faster. */
function tellsOfCorruption({ state, engine, world }: GuideView): boolean {
  if (state.journey?.place !== 0 || completedHere(engine) !== 1) return false;
  const { x: east, y } = middleOf(engine);
  const x = world.grid.column(east, 2);
  const reach = state.planets.home.corruption.find((disc) => disc.x === x && disc.y === y)?.reach;
  return reach !== undefined && reach >= TOLD.from && reach < TOLD.until;
}

/**
 * Only in the stage after the one that opens the Research Lab, and only if the Core can pay for it: no
 * research is needed, so whoever does not want any hears no more of it.
 */
function suggestsLab({ state, core, progress }: GuideView): boolean {
  const opened = buildingOpenedBy('research_lab');
  const { technologies, research, planets } = state;
  return (
    opened.by === 'stage' &&
    progress.stage === opened.stage + 1 &&
    technologies.length === 0 &&
    research.chosen === null &&
    !planets.home.buildings.some(({ type }) => type === 'research_lab') &&
    itemEntries(BUILDINGS.research_lab.cost).every(
      ([item, needed]) => (core.stock[item] ?? 0) >= needed,
    )
  );
}

/** On this planet, as nothing that was made on another one still stands. */
function made({ statistics, journey }: Readonly<State>, item: ItemId): number {
  const count = ({ extracted, crafted }: Statistics) =>
    (extracted[item] ?? 0) + (crafted[item] ?? 0);
  return count(statistics) - (journey ? count(journey.before) : 0);
}

/** What was burnt or made into something else on this planet. */
const used = ({ statistics, journey }: Readonly<State>, item: ItemId): number =>
  (statistics.consumed[item] ?? 0) - (journey?.before.consumed[item] ?? 0);

const generatorFor = (kind: PowerKind) =>
  GENERATOR_TYPES.find((type) => generatorOf(type).kind === kind) ?? GENERATOR_TYPES[0];
const poleFor = (kind: PowerKind) =>
  POLE_TYPES.find((type) => poleKind(type) === kind) ?? POLE_TYPES[0];

/**
 * What stands still at the Engine, although something it wants is right behind. A dead end does no
 * harm while the same comes another way.
 */
function blockedBy({ state, engine, buildingAt, lastMinute }: GuideView): ItemId | null {
  for (const belt of state.planets.home.buildings) {
    if (belt.type !== 'conveyor') continue;
    const [front, ...behind] = belt.items;
    if (front?.pos !== AT_THE_END || engineRoomFor(engine, front.item) > 0) continue;
    const next = ahead(belt, belt.rotation);
    if (buildingAt(next.x, next.y)?.type !== 'engine') continue;
    if (behind.some(({ item }) => engineRoomFor(engine, item) > 0 && !lastMinute(item)?.fed))
      return front.item;
  }
  return null;
}

/** Where an item is stuck for good, counted from the Engine at home and from the Core elsewhere. */
function jammedBy({ state, world, engine, jam, abroad }: GuideView): GuideStep | null {
  const step = (
    found: Jam | null,
    buildings: readonly Readonly<BuildingState>[],
    from: Readonly<EngineState> | Readonly<CoreState>,
    { grid }: WorldMap,
  ): GuideStep | null => {
    const holder = buildings.find(({ id }) => id === found?.holder);
    if (!found || !holder) return null;
    const at = { x: holder.x, y: holder.y };
    const half = BUILDINGS[from.type].size / 2;
    const way = directionTo({ x: from.x + half, y: from.y + half }, at, grid);
    return { kind: 'jammed', item: found.item, holder: holder.type, to: found.to, at, ...way };
  };
  const here = step(jam, state.planets.home.buildings, engine, world);
  if (here || !abroad) return here;
  const there = step(abroad.jam, abroad.state.buildings, abroad.core, abroad.world);
  return there && { ...there, on: 'frozen' };
}

/** Follows the recipes back from an item to the ground, and finds the first missing link. */
class Chain implements AtHome {
  readonly expedition: Expedition;
  readonly #view: GuideView;
  readonly #machines: readonly Readonly<MachineState>[];
  /** Items being looked at, as buildings may cost what they help to make. */
  readonly #open = new Set<ItemId>();
  /** Items whose makers `slowest` has judged. */
  readonly #followed = new Set<ItemId>();
  /** While it looks for what is too slow, what that costs is only waited for. */
  #isJudging = false;

  constructor(view: GuideView) {
    this.#view = view;
    this.expedition = new Expedition(this, view.state.planets.home, view.abroad, view.progress);
    this.#machines = view.state.planets.home.buildings.filter(
      (building): building is MachineState => isMachineType(building.type) && 'enabled' in building,
    );
  }

  /** Whether a conveyor to such a building stands. */
  arrives(item: ItemId, to: Where): boolean {
    return this.#view.isTravelling(item, to) || this.#view.isLinked(item, to);
  }

  /** Bringing an item somewhere, or waiting for it if a conveyor stands. */
  lead(item: ItemId, to: BuildingType, where: Where): GuideStep {
    return this.arrives(item, where)
      ? { kind: 'on_the_way', item, to }
      : { kind: 'lead', item, to };
  }

  /** What a machine without a recipe needs to make the item, or `null` if there is none. */
  #idle(recipeId: string): GuideStep | null {
    const recipe = RECIPES[recipeId];
    const idle = this.#machines.find(
      ({ type, recipeId: chosen }) => type === recipe?.machine && chosen === null,
    );
    if (!recipe || !idle) return null;
    if (BUILDINGS[idle.type].machine?.recipeFrom === 'player')
      return { kind: 'choose_recipe', building: idle.type, recipeId };
    const [input] = itemEntries(recipe.inputs);
    return input ? this.lead(input[0], idle.type, ({ id }) => id === idle.id) : null;
  }

  /** What to do next to get the item made, or `null` if it is being made. */
  make(item: ItemId): GuideStep | null {
    if (this.#open.has(item)) return null;
    this.#open.add(item);
    try {
      return this.#make(item);
    } finally {
      this.#open.delete(item);
    }
  }

  #make(item: ItemId): GuideStep | null {
    if (isImported(item)) return this.expedition.next(item);
    const { state, progress, powerOf } = this.#view;
    const found = Object.entries(RECIPES).find(
      ([id, { output }]) => output.item === item && isRecipeOpen(id, progress),
    );
    if (!found) throw new Error(`No recipe makes ${item}`);
    const [recipeId, recipe] = found;
    const inputs = itemEntries(recipe.inputs).map(([input]) => input);
    // While an input is made for the first time, the next machine can already be built.
    let waiting: GuideStep | null = null;
    for (const input of inputs) {
      const step = this.make(input);
      if (isWaiting(step)) waiting ??= step;
      else if (step) return step;
    }

    const maker = this.#machines.filter(
      (machine) => RECIPES[machine.recipeId ?? '']?.output.item === item,
    );
    const [first] = maker;
    if (!first) return this.#idle(recipeId) ?? this.build(recipe.machine, item);
    if (powerNeed(first).kW > 0 && !maker.some(({ id }) => powerOf(id) > 0))
      return this.#power(first, powerNeed(first).kind);
    if (made(state, item) > 0) return waiting;
    const missing = inputs.find((input) => !first.crafting && !first.input[input]);
    return missing
      ? this.lead(missing, first.type, ({ id }) => id === first.id)
      : { kind: 'wait', item };
  }

  /** What a machine waits for, to eat or to work with. */
  #missing({ type, recipeId, crafting, input, feed }: Readonly<MachineState>): ItemId[] {
    const missing: ItemId[] = [];
    if (feed && isDemonType(type)) {
      const { item: food } = feedOf(type);
      if (feed.left === 0 && !feed.items[food]) missing.push(food);
    }
    const recipe = RECIPES[recipeId ?? ''] ?? recipesOf(type)[0]?.[1];
    if (!crafting)
      for (const [item, needed] of itemEntries(recipe?.inputs ?? {}))
        if ((input[item] ?? 0) < needed) missing.push(item);
    return missing;
  }

  /** What Demon Engines lack. */
  demons(): GuideStep | null {
    let waiting: GuideStep | null = null;
    for (const machine of this.#machines) {
      const { id, type } = machine;
      if (!isDemonType(type)) continue;
      for (const item of this.#missing(machine)) {
        const step = this.make(item) ?? this.lead(item, type, (building) => building.id === id);
        if (isWaiting(step)) waiting ??= step;
        else return step;
      }
    }
    return waiting;
  }

  /** The Demon Engine that makes an item, if the player may build it. */
  #demonFor(item: ItemId): DemonType | undefined {
    const { progress } = this.#view;
    return DEMON_TYPES.find(
      (type) =>
        isBuildingOpen(type, progress) &&
        recipesOf(type).some(([, { output }]) => output.item === item),
    );
  }

  /** Deposits can be full, wherever they are. */
  #hasRoom(type: BuildingType, item: ItemId): boolean {
    return BUILDINGS[type].placement !== 'deposit' || this.#view.search(item, type).kind !== 'none';
  }

  /** Looking for a place for such a building, or `null` if there is one in sight. */
  #explore(building: BuildingType, item: ItemId): GuideStep | null {
    if (BUILDINGS[building].placement !== 'deposit') return null;
    const { kind, ...clue } = this.#view.search(item, building);
    if (kind !== 'hidden' || !('from' in clue)) return null;
    return this.pay('conveyor', EXPLORING) ?? { kind: 'explore', item, building, ...clue };
  }

  /** Where nothing runs out, a whole minute without an item means that a conveyor is missing. */
  #isMissing(item: ItemId, to: Where): boolean {
    return !this.#view.fields || !this.arrives(item, to);
  }

  /** Why an item that arrived before no longer does, or `null` if it is only slow. */
  stalled(item: ItemId, to: BuildingType): GuideStep | null {
    const elsewhere: GuideStep | null = this.#isMissing(item, ({ type }) => type === to)
      ? { kind: 'lead', item, to }
      : null;
    const makers = this.#machines.filter(
      ({ recipeId }) => RECIPES[recipeId ?? '']?.output.item === item,
    );
    const [first] = makers;
    // Judged by the whole minute, or the advice would change with every craft.
    if (!first || first.output[item] || this.#view.lastMinute(item)?.made !== 0) return elsewhere;
    const inputs = itemEntries(RECIPES[first.recipeId ?? '']?.inputs ?? {});
    const missing = inputs.find(([input, needed]) => (first.input[input] ?? 0) < needed);
    if (missing && this.expedition.isShipped(missing[0])) return null;
    if (!missing) return elsewhere;
    return this.#isMissing(missing[0], ({ id }) => id === first.id)
      ? { kind: 'lead', item: missing[0], to: first.type }
      : this.stalled(missing[0], first.type);
  }

  /**
   * Follows the recipes back to the machines that are busy while others wait for them. Without power a
   * Demon Engine is out of reach: what it costs and eats is made with power.
   */
  slowest(item: ItemId, waiting: BuildingType, isDark = false): GuideStep | null {
    // A Maw on a grave digs up what it eats.
    if (this.#followed.has(item)) return null;
    this.#followed.add(item);
    const { core, progress, lastMinute, groundPercent, fields, search, world } = this.#view;
    const last = lastMinute(item);
    if (!last) return null;
    if (isImported(item)) return this.expedition.slowest(item, last);
    if (waiting !== 'core' && (core.stock[item] ?? 0) > PLENTY && last.stored > STREAM)
      return { kind: 'divert', item, to: waiting };
    const makers = this.#machines.filter(
      ({ recipeId }) => RECIPES[recipeId ?? '']?.output.item === item,
    );
    const [first] = makers;
    if (!first) return null;
    const perMinute = makers.reduce((sum, machine) => {
      const recipe = RECIPES[machine.recipeId ?? ''];
      if (!recipe) return sum;
      const percent = (speedPercent(machine.type, progress) * groundPercent(machine)) / 100;
      const left = this.#isOnEmpty(machine) ? emptyPercent(progress) / 100 : 1;
      return sum + (recipe.output.count * 12 * percent * left) / recipe.ticks;
    }, 0);
    const isOnEmpty = makers.some((machine) => this.#isOnEmpty(machine));
    // So few that a minute can have one less by chance.
    const enough = isOnEmpty ? Math.max(1, Math.floor(perMinute * BUSY)) : perMinute * BUSY;
    if (last.made >= enough) {
      const demon = isDark ? undefined : this.#demonFor(item);
      const ordinary = makers.find(({ type }) => !isDemonType(type))?.type;
      const type = [demon, ordinary].find((entry) => entry && this.#hasRoom(entry, item));
      if (!type) return null;
      if (type === demon && !makers.some((maker) => maker.type === demon))
        return this.build(type, item);
      const place = isOnEmpty && fields ? search(item, type) : null;
      const onFresh = place?.kind === 'here' && !fields?.isEmpty(place.at.x, place.at.y);
      return (
        this.#idle(first.recipeId ?? '') ??
        this.#explore(type, item) ??
        this.pay(type, 1) ?? {
          kind: 'more',
          building: type,
          item,
          ...(onFresh && { onFresh }),
        }
      );
    }
    for (const type of new Set(makers.map((maker) => maker.type))) {
      const { recipeId } = makers.find((maker) => maker.type === type) ?? first;
      const inputs = itemEntries(RECIPES[recipeId ?? '']?.inputs ?? {}).map(([input]) => input);
      if (isDemonType(type)) inputs.push(feedOf(type).item);
      // Others may use up all of an input that these have enough of, so what they wait for comes first.
      // On flat maps, the advice stays as it always was.
      if (world.grid.wraps) {
        const missing = makers.flatMap((maker) =>
          maker.type === type ? this.#missing(maker) : [],
        );
        inputs.sort((a, b) => Number(missing.includes(b)) - Number(missing.includes(a)));
      }
      for (const input of inputs) {
        const step = this.slowest(input, type, isDark);
        if (step) return step;
      }
    }
    return null;
  }

  #isOnEmpty(machine: Readonly<MachineState>): boolean {
    return isDrill(machine) && !!this.#view.fields?.isEmpty(machine.x, machine.y);
  }

  /**
   * What generators without fuel need, where that can be what power lacks: ore that runs out makes
   * coal scarce, and then another generator is of no use. `null` if they all burn.
   */
  #unlit(kind: PowerKind): GuideStep | null {
    const type = generatorFor(kind);
    const [fuel] = generatorOf(type).fuels;
    const unlit = this.#view.state.planets.home.buildings.find(
      (building) =>
        building.type === type && building.energy === 0 && itemEntries(building.fuel).length === 0,
    );
    if (!this.#view.fields || !fuel || !unlit) return null;
    return (
      this.make(fuel) ??
      this.slowest(fuel, type) ??
      this.lead(fuel, type, ({ id }) => id === unlit.id)
    );
  }

  /** What to do if power is short. */
  power(): GuideStep | null {
    const short = POWER_KINDS.find((kind) => this.#view.power[kind]?.shortage);
    if (!short) return null;
    const building = generatorFor(short);
    return this.#unlit(short) ?? this.pay(building, 1) ?? { kind: 'more_power', building };
  }

  /** What to say of the fields that are worked, the emptiest first. */
  field(): Extract<GuideStep, { kind: 'field_low' | 'field_empty' | 'explore' }> | null {
    const { core, fields } = this.#view;
    if (!fields) return null;
    // Nothing but the Core takes such an item, and that has enough. Others are used on their way.
    const isPlenty = (item: ItemId) =>
      (core.stock[item] ?? 0) > PLENTY &&
      !Object.values(RECIPES).some(({ inputs }) => inputs[item]) &&
      !ENGINE_STAGES.some(({ demand }) => demand[item]);
    const worked = this.#machines
      .filter((machine) => machine.enabled && isDrill(machine))
      .flatMap(({ x, y, type }) => {
        const level = fields.level(x, y);
        return level ? [{ ...level, type }] : [];
      });
    const isGood = ({ left, holds }: FieldLevel) => left * FIFTH > holds;
    const [worst] = worked
      .filter(({ item, left, holds }) => {
        const isLow = left * FIFTH < holds;
        return (
          isLow && !isPlenty(item) && !worked.some((other) => other.item === item && isGood(other))
        );
      })
      .sort((a, b) => a.left / a.holds - b.left / b.holds);
    if (!worst) return null;
    const { item, left, holds, type } = worst;
    const last = fields.levels(item).some(isGood) ? {} : { isLast: true as const };
    if (left === 0 && !last.isLast && (core.stock[item] ?? 0) <= PLENTY) {
      const way = this.#explore(type, item);
      if (way?.kind === 'explore') return way;
    }
    return left > 0
      ? { kind: 'field_low', item, left, holds, ...last }
      : { kind: 'field_empty', item, ...last };
  }

  /** Placing a building, or what is needed to pay for it. */
  build(building: BuildingType, item: ItemId | null): GuideStep {
    const { engine } = this.#view;
    const missing = (item && this.#explore(building, item)) ?? this.pay(building, 1);
    if (missing) return missing;
    if (BUILDINGS[building].placement !== 'deposit' || !item)
      return { kind: 'build', building, item };
    const centre = {
      x: engine.x + BUILDINGS.engine.size / 2,
      y: engine.y + BUILDINGS.engine.size / 2,
    };
    return { kind: 'extract', building, item, ...this.#way(centre, item, building) };
  }

  /** How to get what so many of a building cost, or `null` if the Core holds it. */
  pay(building: BuildingType, count: number): GuideStep | null {
    const cost: ItemCounts = {};
    for (const [part, each] of itemEntries(BUILDINGS[building].cost)) cost[part] = each * count;
    return this.afford(cost, building) ?? this.#keep(cost);
  }

  /**
   * Before the last of what nothing makes yet is spent, something has to make it. Where ore is scarce,
   * the Core could otherwise be left without the means for the Extractor that brings more.
   */
  #keep(cost: Readonly<ItemCounts>): GuideStep | null {
    const { core, state, fields } = this.#view;
    if (!fields) return null;
    for (const [part, reserve] of itemEntries(BUILDINGS.extractor.cost)) {
      const left = (core.stock[part] ?? 0) - (cost[part] ?? 0);
      if (!cost[part] || left >= reserve || this.#open.has(part) || made(state, part) > 0) continue;
      const step = this.make(part);
      // What is to be paid for now can still be had.
      if (step && !isWaiting(step) && step.kind !== 'recycle') return step;
    }
    return null;
  }

  /** What the Core lacks for the departure, or what holds that up. */
  kit(): GuideStep | null {
    const step = this.afford(STARTER_KIT, 'departure');
    if (!step) return null;
    const isOwn =
      (step.kind === 'supply' || step.kind === 'collect') && step.building === 'departure';
    // What the factory itself lacks comes first.
    return neededFor('departure', isOwn ? this.#judge(step) : step);
  }

  /** What holds up something the Core gets too slowly, or the step itself if it is enough to wait. */
  #judge(step: Extract<GuideStep, { kind: 'supply' | 'collect' }>): GuideStep {
    const { item, have, needed } = step;
    const last = this.#view.lastMinute(item);
    if (!last || this.#isJudging) return step;
    const stored = Math.max(0, last.stored);
    // Without a line to the Core, that is what to say.
    if (step.kind === 'supply' && stored === 0) return step;
    const isLate = needed - have > stored * PATIENCE;
    if (!isLate && step.kind === 'supply') return step;
    this.#isJudging = true;
    const cause =
      (stored === 0 ? this.stalled(item, 'core') : null) ??
      this.power() ??
      this.slowest(item, 'core');
    this.#isJudging = false;
    // What is coming, though slowly, is no reason to demolish anything.
    if (!cause || isWaiting(cause) || cause.kind === 'recycle') return step;
    return isLate || step.kind === 'supply' ? cause : { ...step, instead: cause };
  }

  /** The same for any cost. */
  afford(cost: Readonly<ItemCounts>, building: Purpose): GuideStep | null {
    const { core, state, fields } = this.#view;
    for (const [part, needed] of itemEntries(cost)) {
      const have = core.stock[part] ?? 0;
      if (have >= needed) continue;
      const step = this.#open.has(part) ? { kind: 'recycle' as const, building } : this.make(part);
      if (step) return step;
      if (made(state, part) === 0) return { kind: 'recycle', building };
      if (!this.arrives(part, isCore))
        return { kind: 'supply', item: part, have, needed, building };
      const wait = { kind: 'collect', item: part, have, needed, building } as const;
      // Where ore runs out, a line that stands may bring next to nothing. `kit` looks for itself.
      return fields && building !== 'departure' ? this.#judge(wait) : wait;
    }
    return null;
  }

  #way(from: Tile, item: ItemId, building: BuildingType) {
    const place = this.#view.search(item, building);
    const { grid, startDeposits, distantDeposits, canReach } = this.#view.world;
    if (place.kind === 'here') return directionTo(from, place.at, grid);
    // All of it is taken, so something has to make room.
    const near = Object.entries(startDeposits).find(([resource]) => resource === item)?.[1];
    const all = Object.entries(distantDeposits).find(([resource]) => resource === item)?.[1] ?? [];
    // On a belt they stand in no order.
    const far = grid.wraps
      ? all
          .filter(({ x, y }) => canReach(x, y))
          .sort((a, b) => squaredDistance(grid, from, a) - squaredDistance(grid, from, b))[0]
      : all[0];
    const site = near ?? far ?? from;
    return directionTo(from, site, grid);
  }

  #power(machine: Readonly<BuildingState>, power: PowerKind): GuideStep {
    const type = generatorFor(power);
    const generators = this.#view.state.planets.home.buildings.filter(
      (entry): entry is GeneratorState => entry.type === type,
    );
    if (generators.length === 0) return this.build(type, null);
    if (generators.some(({ energy, fuel }) => energy > 0 || itemEntries(fuel).length > 0)) {
      const { grid } = this.#view.world;
      const far = ({ x, y }: Tile) =>
        Math.max(Math.abs(grid.across(machine.x, x)), Math.abs(y - machine.y));
      const poles = Math.ceil(Math.min(...generators.map(far)) / POLE_RANGE) + 1;
      return this.pay(poleFor(power), poles) ?? { kind: 'connect', building: machine.type, power };
    }
    const [fuel] = generatorOf(type).fuels;
    if (!fuel) throw new Error('Nothing burns');
    // Where ore runs out, they can go out one after the other although all of it is brought to them.
    const isShort = this.#view.fields !== null && used(this.#view.state, fuel) > 0;
    return (
      this.make(fuel) ??
      (isShort ? this.slowest(fuel, type, true) : null) ??
      this.lead(fuel, type, (building) => building.type === type)
    );
  }
}
