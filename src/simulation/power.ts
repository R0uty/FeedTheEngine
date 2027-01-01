import { generatorOf, poleKind, WARD } from '../data/buildings';
import { mayNeed, powerNeed } from '../data/power';
import { ITEMS } from '../data/resources';
import {
  isGeneratorType,
  isWorkerType,
  isPoleType,
  POWER_KINDS,
  type PowerKind,
} from '../shared/building';
import type { PowerSummary } from '../shared/hud';
import { addItems, itemEntries, type ItemId } from '../shared/items';
import type { Grid } from '../world/grid';
import { poleArea, polesConnect } from '../world/power';
import type {
  BuildingState,
  GeneratorState,
  LabState,
  MachineState,
  PoleState,
  WardState,
  Statistics,
} from './state';

/** Full satisfaction, and the work of one tick at full power. */
export const FULL = 1000;
/** One kilowatt for one tick, in joules. */
const JOULES_PER_KW = 50;
const FUEL_BUFFER = 2;

/** What draws power while it works on something. */
export type Worker = MachineState | LabState;

const isBusy = (worker: Worker): boolean =>
  worker.enabled && (worker.type === 'research_lab' ? worker.work !== null : worker.crafting);

interface Network {
  readonly kind: PowerKind;
  readonly generators: GeneratorState[];
  /** All that might draw this kind of power. What they draw follows from what they work on. */
  readonly workers: Worker[];
  /** How many Blight Beacons it serves. They always draw the same. */
  wards: number;
}

/** For each fuel, what technologies make of its energy; 100 is normal. */
type FuelPercent = (item: ItemId) => number;

/** In joules. */
const fuelEnergy = (item: ItemId, percent: FuelPercent): number =>
  (ITEMS[item].fuelKJ ?? 0) * 10 * percent(item);

export const burns = ({ type }: Pick<GeneratorState, 'type'>, item: ItemId): boolean =>
  generatorOf(type).fuels.includes(item);

export function acceptFuel(generator: GeneratorState, item: ItemId): boolean {
  const held = itemEntries(generator.fuel).reduce((sum, [, count]) => sum + count, 0);
  if (!burns(generator, item) || held >= FUEL_BUFFER) return false;
  addItems(generator.fuel, item, 1);
  return true;
}

/** What a generator could deliver in this tick, in joules. */
function available({ type, energy, fuel }: GeneratorState, percent: FuelPercent): number {
  const stored = itemEntries(fuel).reduce(
    (sum, [item, count]) => sum + count * fuelEnergy(item, percent),
    energy,
  );
  return Math.min(generatorOf(type).powerKW * JOULES_PER_KW, stored);
}

function burn(
  generator: GeneratorState,
  joules: number,
  percent: FuelPercent,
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

export interface PowerLine {
  readonly kind: PowerKind;
  readonly from: PoleState;
  readonly to: PoleState;
}

const isGenerator = (building: BuildingState): building is GeneratorState =>
  isGeneratorType(building.type);

/** Poles and what they serve. Derived from the state whenever a building changes. */
export class PowerGrid {
  readonly #networks: Network[] = [];
  /** A building may stand in reach of both kinds of pole. */
  readonly #networkOf: Readonly<Record<PowerKind, Map<number, Network>>> = {
    normal: new Map(),
    infernal: new Map(),
  };
  /** Until something changes. Every machine of a network asks for the same numbers. */
  readonly #measured = new Map<Network, Measurement>();
  /** Pairs of connected poles, for drawing. */
  readonly lines: PowerLine[] = [];
  readonly #fuelPercent: FuelPercent;
  readonly #stands: (worker: Worker) => boolean;

  constructor(
    buildings: readonly BuildingState[],
    buildingAt: (x: number, y: number) => BuildingState | undefined,
    grid: Grid,
    fuelPercent: FuelPercent,
    /** Whether something stops a worker altogether, so that it draws nothing. */
    stands: (worker: Worker) => boolean = () => false,
  ) {
    this.#fuelPercent = fuelPercent;
    this.#stands = stands;
    for (const kind of POWER_KINDS) this.#connect(kind, buildings, buildingAt, grid);
  }

  #connect(
    kind: PowerKind,
    buildings: readonly BuildingState[],
    buildingAt: (x: number, y: number) => BuildingState | undefined,
    grid: Grid,
  ): void {
    const networkOf = this.#networkOf[kind];
    const poles = buildings.filter(
      (building): building is PoleState =>
        isPoleType(building.type) && poleKind(building.type) === kind,
    );
    const neighbours = new Map<PoleState, PoleState[]>(poles.map((pole) => [pole, []]));
    for (const [i, first] of poles.entries()) {
      for (const second of poles.slice(i + 1)) {
        if (!polesConnect(first, second, grid)) continue;
        this.lines.push({ kind, from: first, to: second });
        neighbours.get(first)?.push(second);
        neighbours.get(second)?.push(first);
      }
    }

    for (const start of poles) {
      if (networkOf.has(start.id)) continue;
      const network: Network = { kind, generators: [], workers: [], wards: 0 };
      this.#networks.push(network);
      networkOf.set(start.id, network);
      const stack = [start];
      for (let pole = stack.pop(); pole; pole = stack.pop()) {
        for (const { x, y } of poleArea(pole)) {
          const served = buildingAt(x, y);
          if (!served || networkOf.has(served.id)) continue;
          if (isGenerator(served)) {
            if (generatorOf(served.type).kind !== kind) continue;
            network.generators.push(served);
          } else if (isWorkerType(served.type) && mayNeed(served.type, kind))
            network.workers.push(served as Worker);
          else if (served.type === 'ward' && WARD.kind === kind) network.wards += 1;
          else continue;
          networkOf.set(served.id, network);
        }
        for (const next of neighbours.get(pole) ?? []) {
          if (networkOf.has(next.id)) continue;
          networkOf.set(next.id, network);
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
    const measurement = measure(network, this.#fuelPercent, this.#stands);
    this.#measured.set(network, measurement);
    return measurement;
  }

  /** Burns fuel for this tick and returns how well each machine or Blight Beacon is supplied in it, from 0 to 1000. */
  step(statistics: Statistics): (building: Worker | WardState) => number {
    const satisfaction = new Map<Network, number>();
    const percent = this.#fuelPercent;
    for (const network of this.#networks) {
      const { demand, supply, satisfied } = measure(network, percent, this.#stands);
      satisfaction.set(network, satisfied);
      let left = Math.min(demand, supply);
      for (const generator of network.generators) {
        if (left === 0) break;
        const share = Math.min(left, available(generator, percent));
        burn(generator, share, percent, statistics);
        left -= share;
      }
    }
    return (building) => {
      const { kind, kW } =
        building.type === 'ward' ? { kind: WARD.kind, kW: WARD.powerKW } : powerNeed(building);
      if (kW === 0) return FULL;
      const network = this.#networkOf[kind].get(building.id);
      return (network && satisfaction.get(network)) ?? 0;
    };
  }

  /** How well a building is supplied now, from 0 to 1000. 0 without a network. */
  satisfaction(building: BuildingState): number {
    const network = this.#networkFor(building);
    return network ? this.#measure(network).satisfied : 0;
  }

  /** Whether a generator delivers now. `step` takes the power from the first ones that have it. */
  isDelivering(id: number): boolean {
    const network = this.#networks.find(({ generators }) => generators.some((g) => g.id === id));
    if (!network) return false;
    const { demand, supply } = this.#measure(network);
    let left = Math.min(demand, supply);
    for (const generator of network.generators) {
      if (left === 0) return false;
      const share = Math.min(left, available(generator, this.#fuelPercent));
      if (generator.id === id) return share > 0;
      left -= share;
    }
    return false;
  }

  /** Of the network that supplies a building, or that it belongs to. */
  summaryOf(building: BuildingState): PowerSummary | null {
    const network = this.#networkFor(building);
    return network ? this.#summarize([network]) : null;
  }

  /** Of all networks of a kind together. */
  summary(kind: PowerKind): PowerSummary | null {
    const networks = this.#networks.filter((network) => network.kind === kind);
    return networks.length > 0 ? this.#summarize(networks) : null;
  }

  #networkFor(building: BuildingState): Network | undefined {
    const { type, id } = building;
    if (isPoleType(type)) return this.#networkOf[poleKind(type)].get(id);
    if (isGeneratorType(type)) return this.#networkOf[generatorOf(type).kind].get(id);
    if (type === 'ward') return this.#networkOf[WARD.kind].get(id);
    if (!isWorkerType(type)) return undefined;
    return this.#networkOf[powerNeed(building as Worker).kind].get(id);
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

function measure(
  { kind, generators, workers, wards }: Network,
  percent: FuelPercent,
  stands: (worker: Worker) => boolean,
): Measurement {
  let demand = wards * WARD.powerKW * JOULES_PER_KW;
  for (const worker of workers)
    if (isBusy(worker)) {
      const need = powerNeed(worker);
      if (need.kind === kind && !stands(worker)) demand += need.kW * JOULES_PER_KW;
    }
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
