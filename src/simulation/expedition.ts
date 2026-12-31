import { BARGE } from '../data/barges';
import { BUILDINGS, HEATER, POLE_RANGE, STARTING_STOCK } from '../data/buildings';
import { LANDING_STOCK } from '../data/planets';
import { powerNeed } from '../data/power';
import { bargeLoad, type Progress } from '../data/progression';
import { RECIPES } from '../data/recipes';
import type { DistantDeposit } from '../data/resources';
import type { BuildingType, Tile } from '../shared/building';
import { directionTo, type GuideStep, type Purpose } from '../shared/guide';
import type { PowerSummary } from '../shared/hud';
import { addItems, itemEntries, type ItemCounts, type ItemId } from '../shared/items';
import type { WorldMap } from '../world/generateWorld';
import { isFuelled, isFuelPort, isPad } from './barges';
import { isLit } from './cold';
import type { Destination, Jam } from './logistics';
import type { LastMinute } from './rates';
import { EXPLORING, type Finding } from './search';
import type { BuildingState, CoreState, GeneratorState, MachineState, PlanetState } from './state';

/** The guide's advice about the frozen planet, from the first Barge Pad to a steady supply. */

type Where = Destination;

/** What the guide may see of the frozen planet. */
export interface Abroad {
  state: Readonly<PlanetState>;
  world: WorldMap;
  core: Readonly<CoreState>;
  power: PowerSummary | null;
  powerOf(id: number): number;
  isWarm(building: Readonly<BuildingState>): boolean;
  isTravelling(item: ItemId, to: Where): boolean;
  isLinked(item: ItemId, to: Where): boolean;
  jam: Jam | null;
  search(item: ItemId, type: BuildingType): Finding;
}

/** What it asks of the guide's knowledge about home. */
export interface AtHome {
  make(item: ItemId): GuideStep | null;
  lead(item: ItemId, to: BuildingType, where: Where): GuideStep;
  afford(cost: Readonly<ItemCounts>, purpose: Purpose): GuideStep | null;
}

/** What only the frozen planet has. */
const IMPORTED: readonly ItemId[] = ['still_iron'] satisfies DistantDeposit[];
export const isImported = (item: ItemId): boolean => IMPORTED.includes(item);

const isCargoPort: Where = (pad, port) => isPad(pad) && !isFuelPort(pad, port);
const isHomeFuelPort: Where = (pad, port) => isPad(pad) && isFuelPort(pad, port);
const isHeater: Where = ({ type }) => type === 'heater';
const isGenerator: Where = ({ type }) => type === 'generator';
const isCore: Where = ({ type }) => type === 'core';
const MINER = 'deep_extractor';
const BUSY = 0.85;
const TICKS_PER_MINUTE = 1200;

const onTheWay = ({ kind }: GuideStep) => kind === 'on_the_way' || kind === 'wait';
const there = (step: GuideStep): GuideStep => ({ ...step, on: 'frozen' });

export class Expedition {
  readonly #atHome: AtHome;
  readonly #home: Readonly<PlanetState>;
  readonly #abroad: Abroad | null;
  readonly #progress: Progress;

  constructor(
    atHome: AtHome,
    home: Readonly<PlanetState>,
    abroad: Abroad | null,
    progress: Progress,
  ) {
    this.#atHome = atHome;
    this.#home = home;
    this.#abroad = abroad;
    this.#progress = progress;
  }

  /** What to do next to get such an item here, or `null` if it is coming. */
  next(item: ItemId): GuideStep | null {
    const pads = this.#home.buildings.filter(isPad);
    if (pads.length === 0)
      return (
        this.#atHome.afford(BUILDINGS.barge_pad.cost, 'barge_pad') ?? {
          kind: 'build',
          building: 'barge_pad',
          item: null,
        }
      );
    let waiting: GuideStep | null = null;
    if (pads.some((pad) => pad.barge?.at === 'home' && !isFuelled(pad))) {
      const step =
        this.#atHome.make(BARGE.fuel) ?? this.#atHome.lead(BARGE.fuel, 'barge_pad', isHomeFuelPort);
      // Meanwhile, there is something to do for the landing or on the other side.
      if (!onTheWay(step)) return step;
      waiting = step;
    }
    const abroad = this.#abroad;
    if (!abroad) return this.#landing() ?? waiting ?? { kind: 'land' };
    return this.#mine(abroad, item) ?? waiting;
  }

  /** Whether such an item is between a conveyor there and a conveyor here. */
  isShipped(item: ItemId): boolean {
    const landed = this.#home.buildings.filter(isPad);
    const leaving = this.#abroad?.state.buildings.filter(isPad) ?? [];
    return (
      landed.some(
        ({ incoming, barge }) => incoming.includes(item) || barge?.cargo.includes(item),
      ) || leaving.some(({ outgoing }) => outgoing.includes(item))
    );
  }

  /** What holds up a supply that works, or `null` if nothing here does. */
  slowest(item: ItemId, last: LastMinute): GuideStep | null {
    const abroad = this.#abroad;
    if (!abroad) return null;
    const pads = this.#home.buildings.filter(isPad).length;
    if (pads > abroad.state.buildings.filter(isPad).length)
      return (
        this.#pay(abroad, 'barge_pad', 1) ?? there({ kind: 'more', building: 'barge_pad', item })
      );
    const perTrip = (bargeLoad(this.#progress) * TICKS_PER_MINUTE) / (2 * BARGE.ticks);
    if (last.made >= pads * perTrip * BUSY)
      return (
        this.#atHome.afford(BUILDINGS.barge_pad.cost, 'barge_pad') ?? {
          kind: 'more',
          building: 'barge_pad',
          item,
        }
      );
    const most = this.#miners(abroad, item).reduce((sum, { recipeId }) => {
      const recipe = RECIPES[recipeId ?? ''];
      return recipe ? sum + (recipe.output.count * TICKS_PER_MINUTE) / recipe.ticks : sum;
    }, 0);
    if (last.made < most * BUSY) return null;
    return (
      this.#explore(abroad, item) ??
      this.#pay(abroad, MINER, 1) ??
      there({ kind: 'more', building: MINER, item })
    );
  }

  /** The means for the landing. What a new game starts with has to stay at home. */
  #landing(): GuideStep | null {
    const cost: ItemCounts = { ...LANDING_STOCK };
    for (const [item, count] of itemEntries(STARTING_STOCK)) addItems(cost, item, count);
    return this.#atHome.afford(cost, 'landing');
  }

  /** Looking for a place to mine, or `null` if there is one in sight. */
  #explore(abroad: Abroad, item: ItemId): GuideStep | null {
    const { kind, ...clue } = abroad.search(item, MINER);
    if (kind !== 'hidden' || !('from' in clue)) return null;
    return (
      this.#pay(abroad, 'conveyor', EXPLORING) ??
      there({ kind: 'explore', item, building: MINER, ...clue })
    );
  }

  #miners({ state }: Abroad, item: ItemId): MachineState[] {
    return state.buildings.filter(
      (building): building is MachineState =>
        'recipeId' in building && RECIPES[building.recipeId ?? '']?.output.item === item,
    );
  }

  /** Mining there, and all that takes. */
  #mine(abroad: Abroad, item: ItemId): GuideStep | null {
    const { state, core, world, power, powerOf, isWarm } = abroad;
    const miners = this.#miners(abroad, item);
    if (miners.length === 0) {
      const place = abroad.search(item, MINER);
      const site = world.distantDeposits[item as DistantDeposit][0] ?? core;
      const way = directionTo(core, place.kind === 'here' ? place.at : site, world.grid);
      return (
        this.#explore(abroad, item) ??
        this.#pay(abroad, MINER, 1) ??
        there({ kind: 'extract', building: MINER, item, ...way })
      );
    }
    // What nothing takes there keeps the barge, and with it everything else.
    for (const pad of state.buildings) {
      const [front] = isPad(pad) ? pad.incoming : [];
      if (!isPad(pad) || !front || pad.incoming.length < bargeLoad(this.#progress)) continue;
      if (!abroad.isLinked(front, isCore)) return there({ kind: 'unload', item: front });
    }
    let waiting: GuideStep | null = null;
    const coalFor = (to: BuildingType, where: Where): GuideStep | null => {
      const step = this.#bring(abroad, HEATER.fuel, to, where);
      if (!onTheWay(step)) return step;
      waiting ??= step;
      return null;
    };

    const cold = state.buildings.find(
      (building) => 'recipeId' in building && !('feed' in building) && !isWarm(building),
    );
    const heaters = state.buildings.filter((building) => building.type === 'heater');
    if (heaters.some((heater) => !isLit(heater))) {
      const step = coalFor('heater', isHeater);
      if (step) return step;
    } else if (cold)
      return this.#pay(abroad, 'heater', 1) ?? there({ kind: 'warm', building: cold.type });

    const dark = miners.find((miner) => powerNeed(miner).kW > 0 && powerOf(miner.id) === 0);
    const generators = state.buildings.filter(
      (building): building is GeneratorState => building.type === 'generator',
    );
    if (dark && generators.length === 0)
      return (
        this.#pay(abroad, 'generator', 1) ??
        there({ kind: 'build', building: 'generator', item: null })
      );
    const burning = generators.filter(
      ({ energy, fuel }) => energy > 0 || itemEntries(fuel).length > 0,
    );
    if (generators.length > 0 && burning.length === 0) {
      const step = coalFor('generator', isGenerator);
      if (step) return step;
    } else if (dark) {
      const far = ({ x, y }: Tile) =>
        Math.max(Math.abs(world.grid.across(dark.x, x)), Math.abs(y - dark.y));
      const poles = Math.ceil(Math.min(...generators.map(far)) / POLE_RANGE) + 1;
      return (
        this.#pay(abroad, 'power_pole', poles) ??
        there({ kind: 'connect', building: dark.type, power: 'normal' })
      );
    }
    if (power?.shortage && burning.length === generators.length)
      return (
        this.#pay(abroad, 'generator', 1) ?? there({ kind: 'more_power', building: 'generator' })
      );
    if (waiting) return waiting;

    const leaves = abroad.isTravelling(item, isPad) || abroad.isLinked(item, isPad);
    return leaves || this.isShipped(item) ? null : there({ kind: 'lead', item, to: 'barge_pad' });
  }

  /** How to get an item from home to a building there. */
  #bring(abroad: Abroad, item: ItemId, to: BuildingType, where: Where): GuideStep {
    if (abroad.isTravelling(item, where) || abroad.isLinked(item, where))
      return there({ kind: 'on_the_way', item, to });
    if (abroad.state.buildings.some((pad) => isPad(pad) && pad.incoming.includes(item)))
      return there({ kind: 'lead', item, to });
    const leaving = this.#home.buildings.some(
      (pad) => isPad(pad) && (pad.outgoing.includes(item) || pad.barge?.cargo.includes(item)),
    );
    if (leaving) return { kind: 'on_the_way', item, to: 'barge_pad' };
    return this.#atHome.make(item) ?? this.#atHome.lead(item, 'barge_pad', isCargoPort);
  }

  /** What the Core there needs from home to pay for a building, or `null` if it holds enough. */
  #pay(abroad: Abroad, building: BuildingType, count: number): GuideStep | null {
    for (const [item, each] of itemEntries(BUILDINGS[building].cost)) {
      const have = abroad.core.stock[item] ?? 0;
      const needed = each * count;
      if (have >= needed) continue;
      const step = this.#bring(abroad, item, 'core', isCore);
      return step.kind === 'lead' && !step.on
        ? there({ kind: 'supply', item, have, needed, building })
        : step;
    }
    return null;
  }
}
