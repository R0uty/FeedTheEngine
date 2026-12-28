import { BUILDINGS, generatorOf, POLE_RANGE, poleKind } from '../data/buildings';
import { powerNeed } from '../data/power';
import { ENGINE_STAGES } from '../data/engine';
import { isRecipeOpen, speedPercent, type Progress } from '../data/progression';
import { RECIPES } from '../data/recipes';
import { TECHNOLOGIES } from '../data/technologies';
import {
  GENERATOR_TYPES,
  isMachineType,
  POLE_TYPES,
  POWER_KINDS,
  type BuildingType,
  type PowerKind,
  type Tile,
} from '../shared/building';
import type { PowerSummary } from '../shared/hud';
import { DIRECTIONS, type GuideStep } from '../shared/guide';
import { itemEntries, type ItemId } from '../shared/items';
import { TECHNOLOGY_IDS } from '../shared/technology';
import type { WorldMap } from '../world/generateWorld';
import { ahead } from '../world/ports';
import { engineRoomFor } from './engine';
import type { LastMinute } from './rates';
import type {
  BuildingState,
  CoreState,
  EngineState,
  GeneratorState,
  MachineState,
  State,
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
/** The front item of a conveyor waits here. */
const AT_THE_END = 256;

export interface GuideView {
  state: Readonly<State>;
  world: WorldMap;
  engine: Readonly<EngineState>;
  core: Readonly<CoreState>;
  progress: Progress;
  insight: number;
  power: Readonly<Record<PowerKind, PowerSummary | null>>;
  /** `null` before a whole minute was seen, for example after loading. */
  lastMinute(item: ItemId): LastMinute | null;
  powerOf(id: number): number;
  buildingAt(x: number, y: number): Readonly<BuildingState> | undefined;
  /** Whether conveyors carry the item to such a building now. */
  isTravelling(item: ItemId, to: Where): boolean;
  /** Whether conveyors link something that gives the item to such a building. */
  isLinked(item: ItemId, to: Where): boolean;
}

type Where = (building: Readonly<BuildingState>) => boolean;

const isEngine: Where = ({ type }) => type === 'engine';
const isCore: Where = ({ type }) => type === 'core';

/** Nothing to do for this item but wait. There may be something to do for another. */
const isWaiting = (step: GuideStep | null): boolean =>
  step?.kind === 'wait' || step?.kind === 'on_the_way';

/**
 * The next useful step. It follows from what stands and what has been made, so it fits whatever the
 * player has done so far, in any order.
 */
export function nextStep(view: GuideView): GuideStep {
  const { state, engine, core, insight, progress } = view;
  const stage = ENGINE_STAGES[engine.stage];
  const affordable = TECHNOLOGY_IDS.some(
    (id) => !progress.technologies.includes(id) && TECHNOLOGIES[id].insight <= insight,
  );
  const research: GuideStep | null = affordable ? { kind: 'research', insight } : null;
  if (!stage) return research ?? { kind: 'done' };

  const blocker = blockedBy(view);
  if (blocker) return { kind: 'blocked', item: blocker };

  const chain = new Chain(view);
  const wanted = itemEntries(stage.demand).filter(([item]) => engineRoomFor(engine, item) > 0);
  let waiting: GuideStep | null = null;
  let stalled: GuideStep | null = null;
  for (const [item] of wanted) {
    const step = chain.make(item);
    // While one thing is on its way, there may be something to do for the next.
    if (isWaiting(step)) waiting ??= step;
    else if (step) return step;
    else if (!engine.delivered[item]) {
      const lead = chain.lead(item, 'engine', isEngine);
      if (lead.kind === 'lead') return lead;
      waiting ??= lead;
    } else if (view.lastMinute(item)?.fed === 0 && !view.isTravelling(item, isEngine))
      stalled ??= chain.stalled(item);
  }
  if (stalled) return stalled;
  for (const [item] of itemEntries(BUILDINGS.conveyor.cost)) {
    const have = core.stock[item] ?? 0;
    if (have < LOW && made(state, item) > 0 && !chain.arrives(item, isCore))
      return { kind: 'supply', item, have, needed: LOW, building: 'conveyor' };
  }
  const short = POWER_KINDS.find((kind) => view.power[kind]?.shortage);
  if (short) return { kind: 'more_power', building: generatorFor(short) };
  for (const [item] of wanted) {
    const fed = view.lastMinute(item)?.fed;
    const slow = fed !== undefined && engineRoomFor(engine, item) > fed * PATIENCE;
    const step = slow ? chain.slowest(item, 'engine') : null;
    if (isWaiting(step)) waiting ??= step;
    else if (step) return step;
  }
  return research ?? waiting ?? { kind: 'feeding' };
}

const made = ({ statistics }: Readonly<State>, item: ItemId) =>
  (statistics.extracted[item] ?? 0) + (statistics.crafted[item] ?? 0);

const generatorFor = (kind: PowerKind) =>
  GENERATOR_TYPES.find((type) => generatorOf(type).kind === kind) ?? GENERATOR_TYPES[0];
const poleFor = (kind: PowerKind) =>
  POLE_TYPES.find((type) => poleKind(type) === kind) ?? POLE_TYPES[0];

/** What stands still at the Engine, although something it wants is right behind. */
function blockedBy({ state, engine, buildingAt }: GuideView): ItemId | null {
  for (const belt of state.buildings) {
    if (belt.type !== 'conveyor') continue;
    const [front, ...behind] = belt.items;
    if (front?.pos !== AT_THE_END || engineRoomFor(engine, front.item) > 0) continue;
    const next = ahead(belt, belt.rotation);
    if (buildingAt(next.x, next.y)?.type !== 'engine') continue;
    if (behind.some(({ item }) => engineRoomFor(engine, item) > 0)) return front.item;
  }
  return null;
}

/** Follows the recipes back from an item to the ground, and finds the first missing link. */
class Chain {
  readonly #view: GuideView;
  readonly #machines: readonly Readonly<MachineState>[];
  /** Items being looked at, as buildings may cost what they help to make. */
  readonly #open = new Set<ItemId>();

  constructor(view: GuideView) {
    this.#view = view;
    this.#machines = view.state.buildings.filter(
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
      return this.#power(first);
    if (made(state, item) > 0) return waiting;
    const missing = inputs.find((input) => !first.crafting && !first.input[input]);
    return missing
      ? this.lead(missing, first.type, ({ id }) => id === first.id)
      : { kind: 'wait', item };
  }

  /** Why an item that reached the Engine before no longer does. */
  stalled(item: ItemId): GuideStep {
    const elsewhere: GuideStep = { kind: 'lead', item, to: 'engine' };
    const makers = this.#machines.filter(
      ({ recipeId }) => RECIPES[recipeId ?? '']?.output.item === item,
    );
    const [first] = makers;
    // Judged by the whole minute, or the advice would change with every craft.
    if (!first || first.output[item] || this.#view.lastMinute(item)?.made !== 0) return elsewhere;
    const inputs = itemEntries(RECIPES[first.recipeId ?? '']?.inputs ?? {});
    const missing = inputs.find(([input, needed]) => (first.input[input] ?? 0) < needed);
    return missing ? { kind: 'lead', item: missing[0], to: first.type } : elsewhere;
  }

  /** Follows the recipes back to the machines that are busy while others wait for them. */
  slowest(item: ItemId, waiting: BuildingType): GuideStep | null {
    const { core, progress, lastMinute } = this.#view;
    const last = lastMinute(item);
    if (!last) return null;
    if ((core.stock[item] ?? 0) > PLENTY && last.stored > STREAM)
      return { kind: 'divert', item, to: waiting };
    const makers = this.#machines.filter(
      ({ recipeId }) => RECIPES[recipeId ?? '']?.output.item === item,
    );
    const [first] = makers;
    if (!first) return null;
    const perMinute = makers.reduce((sum, { type, recipeId }) => {
      const recipe = RECIPES[recipeId ?? ''];
      if (!recipe) return sum;
      return sum + (recipe.output.count * 12 * speedPercent(type, progress)) / recipe.ticks;
    }, 0);
    if (last.made >= perMinute * BUSY)
      return (
        this.#idle(first.recipeId ?? '') ??
        this.#pay(first.type, 1) ?? { kind: 'more', building: first.type, item }
      );
    for (const [input] of itemEntries(RECIPES[first.recipeId ?? '']?.inputs ?? {})) {
      const step = this.slowest(input, first.type);
      if (step) return step;
    }
    return null;
  }

  /** Placing a building, or what is needed to pay for it. */
  build(building: BuildingType, item: ItemId | null): GuideStep {
    const { engine } = this.#view;
    const missing = this.#pay(building, 1);
    if (missing) return missing;
    if (BUILDINGS[building].placement !== 'deposit' || !item)
      return { kind: 'build', building, item };
    const centre = {
      x: engine.x + BUILDINGS.engine.size / 2,
      y: engine.y + BUILDINGS.engine.size / 2,
    };
    return { kind: 'extract', building, item, ...this.#way(centre, item) };
  }

  /** How to get what so many of a building cost, or `null` if the Core holds it. */
  #pay(building: BuildingType, count: number): GuideStep | null {
    const { core, state } = this.#view;
    for (const [part, each] of itemEntries(BUILDINGS[building].cost)) {
      const have = core.stock[part] ?? 0;
      const needed = each * count;
      if (have >= needed) continue;
      const step = this.#open.has(part) ? { kind: 'recycle' as const, building } : this.make(part);
      if (step) return step;
      return made(state, part) > 0
        ? this.arrives(part, isCore)
          ? { kind: 'collect', item: part, have, needed, building }
          : { kind: 'supply', item: part, have, needed, building }
        : { kind: 'recycle', building };
    }
    return null;
  }

  #way(from: Tile, item: ItemId) {
    const { startDeposits, distantDeposits } = this.#view.world;
    const near = Object.entries(startDeposits).find(([resource]) => resource === item)?.[1];
    const far = Object.entries(distantDeposits).find(([resource]) => resource === item)?.[1][0];
    const site = near ?? far ?? from;
    const [dx, dy] = [site.x - from.x, site.y - from.y];
    const eighth = Math.round((Math.atan2(dy, dx) * 4) / Math.PI);
    return {
      distance: Math.round(Math.hypot(dx, dy)),
      direction: DIRECTIONS[(eighth + 8) % 8] ?? DIRECTIONS[0],
    };
  }

  #power(machine: Readonly<MachineState>): GuideStep {
    const power = powerNeed(machine).kind;
    const type = generatorFor(power);
    const generators = this.#view.state.buildings.filter(
      (entry): entry is GeneratorState => entry.type === type,
    );
    if (generators.length === 0) return this.build(type, null);
    if (generators.some(({ energy, fuel }) => energy > 0 || itemEntries(fuel).length > 0)) {
      const far = ({ x, y }: Tile) => Math.max(Math.abs(x - machine.x), Math.abs(y - machine.y));
      const poles = Math.ceil(Math.min(...generators.map(far)) / POLE_RANGE) + 1;
      return this.#pay(poleFor(power), poles) ?? { kind: 'connect', building: machine.type, power };
    }
    const [fuel] = generatorOf(type).fuels;
    if (!fuel) throw new Error('Nothing burns');
    return this.make(fuel) ?? this.lead(fuel, type, (building) => building.type === type);
  }
}
