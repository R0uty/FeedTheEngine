import { BUILDINGS, GENERATOR_KW } from '../data/buildings';
import { ITEMS } from '../data/resources';
import { isMachineType } from '../shared/building';
import type { PowerSummary } from '../shared/hud';
import { addItems, itemEntries, type ItemId } from '../shared/items';
import { poleArea, polesConnect } from '../world/power';
import type { BuildingState, GeneratorState, MachineState, PoleState, Statistics } from './state';

/** Full satisfaction, and the work of one tick at full power. */
export const FULL = 1000;
/** One kilowatt for one tick, in joules. */
const JOULES_PER_KW = 50;
const FUEL_BUFFER = 2;

interface Network {
  readonly generators: GeneratorState[];
  readonly machines: MachineState[];
}

export const powerNeed = (machine: Pick<MachineState, 'type'>): number =>
  BUILDINGS[machine.type].machine?.powerKW ?? 0;

/** In joules. `percent` is what technologies make of it; 100 is normal. */
const fuelEnergy = (item: ItemId, percent: number): number =>
  (ITEMS[item].fuelKJ ?? 0) * 10 * percent;

export const burns = (item: ItemId): boolean => ITEMS[item].fuelKJ !== undefined;

export function acceptFuel(generator: GeneratorState, item: ItemId): boolean {
  const held = itemEntries(generator.fuel).reduce((sum, [, count]) => sum + count, 0);
  if (!burns(item) || held >= FUEL_BUFFER) return false;
  addItems(generator.fuel, item, 1);
  return true;
}

/** What a generator could deliver in this tick, in joules. */
function available({ energy, fuel }: GeneratorState, percent: number): number {
  const stored = itemEntries(fuel).reduce(
    (sum, [item, count]) => sum + count * fuelEnergy(item, percent),
    energy,
  );
  return Math.min(GENERATOR_KW * JOULES_PER_KW, stored);
}

function burn(
  generator: GeneratorState,
  joules: number,
  percent: number,
  statistics: Statistics,
): void {
  while (generator.energy < joules) {
    const [next] = itemEntries(generator.fuel);
    if (!next) throw new Error('A generator was asked for more energy than it has');
    const [item] = next;
    addItems(generator.fuel, item, -1);
    addItems(statistics.consumed, item, 1);
    generator.energy += fuelEnergy(item, percent);
  }
  generator.energy -= joules;
}

/** Poles and what they serve. Derived from the state whenever a building changes. */
export class PowerGrid {
  readonly #networks: Network[] = [];
  readonly #networkOf = new Map<number, Network>();
  /** Until something changes. Every machine of a network asks for the same numbers. */
  readonly #measured = new Map<Network, Measurement>();
  /** Pairs of connected poles, for drawing. */
  readonly lines: (readonly [PoleState, PoleState])[] = [];
  readonly #fuelPercent: () => number;

  constructor(
    buildings: readonly BuildingState[],
    buildingAt: (x: number, y: number) => BuildingState | undefined,
    fuelPercent: () => number,
  ) {
    this.#fuelPercent = fuelPercent;
    const poles = buildings.filter((building) => building.type === 'power_pole');
    for (const [i, first] of poles.entries()) {
      for (const second of poles.slice(i + 1))
        if (polesConnect(first, second)) this.lines.push([first, second]);
    }
    const neighbours = new Map<PoleState, PoleState[]>(poles.map((pole) => [pole, []]));
    for (const [a, b] of this.lines) {
      neighbours.get(a)?.push(b);
      neighbours.get(b)?.push(a);
    }

    for (const start of poles) {
      if (this.#networkOf.has(start.id)) continue;
      const network: Network = { generators: [], machines: [] };
      this.#networks.push(network);
      this.#networkOf.set(start.id, network);
      const stack = [start];
      for (let pole = stack.pop(); pole; pole = stack.pop()) {
        for (const { x, y } of poleArea(pole)) {
          const served = buildingAt(x, y);
          if (!served || served.type === 'power_pole' || this.#networkOf.has(served.id)) continue;
          if (served.type === 'generator') network.generators.push(served);
          else if (isMachineType(served.type) && powerNeed(served as MachineState) > 0)
            network.machines.push(served as MachineState);
          else continue;
          this.#networkOf.set(served.id, network);
        }
        for (const next of neighbours.get(pole) ?? []) {
          if (this.#networkOf.has(next.id)) continue;
          this.#networkOf.set(next.id, network);
          stack.push(next);
        }
      }
      network.generators.sort((a, b) => a.id - b.id);
    }
  }

  /** To be called whenever machines or fuel may have changed. */
  forget(): void {
    this.#measured.clear();
  }

  #measure(network: Network): Measurement {
    const known = this.#measured.get(network);
    if (known) return known;
    const measurement = measure(network, this.#fuelPercent());
    this.#measured.set(network, measurement);
    return measurement;
  }

  /** Burns fuel for this tick and returns how well each machine is supplied, from 0 to 1000. */
  step(statistics: Statistics): (machine: MachineState) => number {
    const satisfaction = new Map<Network, number>();
    const percent = this.#fuelPercent();
    for (const network of this.#networks) {
      const { demand, supply, satisfied } = measure(network, percent);
      satisfaction.set(network, satisfied);
      let left = Math.min(demand, supply);
      for (const generator of network.generators) {
        if (left === 0) break;
        const share = Math.min(left, available(generator, percent));
        burn(generator, share, percent, statistics);
        left -= share;
      }
    }
    return (machine) => {
      if (powerNeed(machine) === 0) return FULL;
      const network = this.#networkOf.get(machine.id);
      return (network && satisfaction.get(network)) ?? 0;
    };
  }

  /** How well a building's network is supplied now, from 0 to 1000. 0 without a network. */
  satisfaction(id: number): number {
    const network = this.#networkOf.get(id);
    return network ? this.#measure(network).satisfied : 0;
  }

  /** Whether a generator delivers now. `step` takes the power from the first ones that have it. */
  isDelivering(id: number): boolean {
    const network = this.#networkOf.get(id);
    if (!network) return false;
    const { demand, supply } = this.#measure(network);
    let left = Math.min(demand, supply);
    for (const generator of network.generators) {
      if (left === 0) return false;
      const share = Math.min(left, available(generator, this.#fuelPercent()));
      if (generator.id === id) return share > 0;
      left -= share;
    }
    return false;
  }

  /** Of the network a building belongs to. */
  summaryOf(id: number): PowerSummary | null {
    const network = this.#networkOf.get(id);
    return network ? this.#summarize([network]) : null;
  }

  /** Of all networks together. */
  get summary(): PowerSummary | null {
    return this.#networks.length > 0 ? this.#summarize(this.#networks) : null;
  }

  #summarize(networks: readonly Network[]): PowerSummary {
    const summary = { demandKW: 0, supplyKW: 0, shortage: false };
    for (const network of networks) {
      const { demand, supply } = this.#measure(network);
      summary.demandKW += Math.round(demand / JOULES_PER_KW);
      summary.supplyKW += Math.round(supply / JOULES_PER_KW);
      summary.shortage ||= demand > supply;
    }
    return summary;
  }
}

/** In joules for one tick, and how well the demand is met, from 0 to 1000. */
interface Measurement {
  demand: number;
  supply: number;
  satisfied: number;
}

function measure({ generators, machines }: Network, percent: number): Measurement {
  let demand = 0;
  for (const machine of machines)
    if (machine.enabled && machine.crafting) demand += powerNeed(machine) * JOULES_PER_KW;
  let supply = 0;
  for (const generator of generators) supply += available(generator, percent);
  const satisfied =
    demand > 0
      ? Math.min(FULL, Math.floor((FULL * supply) / demand))
      : // Nothing runs, but the player wants to know whether it could.
        supply > 0
        ? FULL
        : 0;
  return { demand, supply, satisfied };
}
