import { BARGE } from '../data/barges';
import { HEATER, STORAGE_CAPACITY } from '../data/buildings';
import { isMachineType, type Rotation, type Tile } from '../shared/building';
import { addItems, ITEM_IDS, itemEntries, type ItemId } from '../shared/items';
import type { Grid } from '../world/grid';
import { ahead, inputPorts, outputPort } from '../world/ports';
import { engineRoomFor, feedEngine } from './engine';
import { isImported } from './expedition';
import { feedGate, isGateBuilt, partsMissing } from './gate';
import { acceptItem, usesItem } from './machines';
import { RECIPES } from '../data/recipes';
import type { Research } from './research';
import { acceptBargeFuel, acceptCargo, isFuelPort } from './barges';
import { acceptHeat } from './cold';
import { acceptFuel, burns } from './power';
import type {
  BuildingState,
  ConveyorState,
  CoreState,
  EngineState,
  GateState,
  GeneratorState,
  HeaterState,
  JunctionState,
  LabState,
  MachineState,
  PadState,
  Side,
  SplitterState,
  Statistics,
  StorageState,
} from './state';

// Belt rules and constants: docs/SIMULATION.md.
export const TILE_LENGTH = 256;
const SPACING = 64;
const SPEED = 16;

type Receiver =
  | MachineState
  | LabState
  | StorageState
  | GeneratorState
  | HeaterState
  | PadState
  | GateState
  | EngineState
  | CoreState;

/** Where an item can go next. */
type Target =
  | { readonly kind: 'belt'; readonly node: BeltNode; readonly side: Side }
  | { readonly kind: 'buffer'; readonly buffer: Buffer }
  | {
      readonly kind: 'receiver';
      readonly receiver: Receiver;
      /** Which of its inputs, for buildings with ports. */
      readonly port: number;
      /** Decides what a Lab takes. */
      readonly research: Research;
    };

/** What the technologies make of what buildings hold. */
export interface Capacities {
  /** How many items a barge carries each way. */
  readonly load: number;
  /** How many items of cargo the Gate takes. */
  readonly cargo: number;
}

/** Something that can hand over an item. */
interface Source {
  /** The item it could hand over now. */
  ready(): ItemId | null;
}

export interface BeltNode extends Source {
  readonly belt: ConveyorState;
  out: Target | null;
  /** What feeds the rear, left and right. */
  readonly feeders: [Source | null, Source | null, Source | null];
  /** How far each item moved in the last tick, in the order of `belt.items`. For smooth drawing. */
  readonly moved: number[];
}

/** Holds one item: a splitter, or one direction through a junction. */
interface Buffer extends Source {
  readonly outs: (Target | null)[];
  /** The output whose turn it is. */
  turn: number;
  isFree(): boolean;
  put(item: ItemId): void;
  clear(): void;
}

type Place = BeltNode | Buffer;
const OPEN: ReadonlySet<Place> = new Set();

/** The output of a machine or storage. */
interface Outlet extends Source {
  /** Whether an item comes out of it, even if none is there now. */
  gives(item: ItemId): boolean;
  readonly into: Target;
  remove(): void;
}

/** Whether an item is meant for a building, by one of its ports. */
export type Destination = (receiver: Readonly<BuildingState>, port: number) => boolean;

/** An item that waits before a building that never takes it, while what it needs waits behind. */
export interface Jam {
  readonly item: ItemId;
  /** The conveyor, splitter or junction that holds it. */
  readonly holder: number;
  readonly to: BuildingState['type'];
}

/** How everything that moves items connects. Derived from the state whenever a building changes. */
export class LogisticsNetwork {
  readonly #belts = new Map<number, BeltNode>();
  /** Each belt after the one it feeds. */
  readonly #beltOrder: BeltNode[] = [];
  readonly #splitters = new Map<number, Buffer>();
  /** For each junction, one buffer per direction of travel. */
  readonly #junctions = new Map<number, Buffer[]>();
  /** Each buffer after those it feeds. */
  readonly #bufferOrder: Buffer[] = [];
  readonly #outlets: Outlet[] = [];
  readonly #capacities: () => Capacities;

  constructor(
    buildings: readonly BuildingState[],
    buildingAt: (x: number, y: number) => BuildingState | undefined,
    grid: Grid,
    capacities: () => Capacities,
    research: Research,
  ) {
    this.#capacities = capacities;
    for (const building of buildings) {
      if (building.type === 'conveyor') this.#belts.set(building.id, beltNode(building));
      else if (building.type === 'splitter') this.#splitters.set(building.id, splitter(building));
      else if (building.type === 'junction') {
        const directions = ([0, 1, 2, 3] as const).map((d) => junctionLane(building, d));
        this.#junctions.set(building.id, directions);
      }
    }

    /** What an item meets that leaves a tile in a direction. */
    const targetFrom = (tile: Tile, direction: Rotation, source: Source): Target | null => {
      const { x, y } = ahead(tile, direction);
      const building = buildingAt(x, y);
      if (!building) return null;
      switch (building.type) {
        case 'power_pole':
        case 'infernal_pole':
        case 'ward':
        case 'dead_engine':
          return null;
        case 'conveyor': {
          const node = this.#belts.get(building.id);
          const side = sideEntered(building, direction);
          if (!node || side === null) return null;
          node.feeders[side] = source;
          return { kind: 'belt', node, side };
        }
        case 'splitter': {
          const buffer = this.#splitters.get(building.id);
          return buffer && building.rotation === direction ? { kind: 'buffer', buffer } : null;
        }
        case 'junction': {
          const buffer = this.#junctions.get(building.id)?.[direction];
          return buffer ? { kind: 'buffer', buffer } : null;
        }
        case 'engine':
        case 'core':
        case 'gate':
          return { kind: 'receiver', receiver: building, port: 0, research };
        default: {
          const port = inputPorts(building).findIndex(
            (input) =>
              grid.across(input.x, tile.x) === 0 &&
              input.y === tile.y &&
              input.direction === direction,
          );
          return port < 0 ? null : { kind: 'receiver', receiver: building, port, research };
        }
      }
    };

    for (const building of buildings) {
      if (building.type === 'conveyor') {
        const node = this.#belts.get(building.id);
        if (node) node.out = targetFrom(building, building.rotation, node);
      } else if (building.type === 'splitter') {
        const buffer = this.#splitters.get(building.id);
        for (const turn of [0, 3, 1])
          buffer?.outs.push(
            targetFrom(building, ((building.rotation + turn) % 4) as Rotation, buffer),
          );
      } else if (building.type === 'junction') {
        this.#junctions.get(building.id)?.forEach((buffer, direction) => {
          buffer.outs.push(targetFrom(building, direction as Rotation, buffer));
        });
      } else {
        const port = outputPort(building);
        const outlet = port && outletOf(building);
        if (!outlet) continue;
        const back = ahead(port, ((port.direction + 2) % 4) as Rotation);
        const into = targetFrom(back, port.direction, outlet);
        // Machines side by side do not hand items to each other.
        if (into && into.kind !== 'receiver') this.#outlets.push({ ...outlet, into });
      }
    }

    this.#sortBelts();
    this.#sortBuffers();
  }

  belt(id: number): BeltNode | undefined {
    return this.#belts.get(id);
  }

  /** The buffers of a splitter or junction. */
  buffers(id: number): readonly Buffer[] {
    const buffer = this.#splitters.get(id);
    return buffer ? [buffer] : (this.#junctions.get(id) ?? []);
  }

  /** Whether conveyors carry an item to such a building now. */
  isTravelling(item: ItemId, to: Destination, closed: ReadonlySet<Place> = OPEN): boolean {
    const from: (Target | null)[] = [];
    for (const node of this.#belts.values())
      if (!closed.has(node) && node.belt.items.some((entry) => entry.item === item))
        from.push(node.out);
    for (const buffer of this.#bufferOrder)
      if (!closed.has(buffer) && buffer.ready() === item) from.push(...buffer.outs);
    return leadsTo(from, item, to, closed);
  }

  /** Whether conveyors link something that gives an item to such a building. */
  isLinked(item: ItemId, to: Destination, closed: ReadonlySet<Place> = OPEN): boolean {
    const from = this.#outlets.filter((outlet) => outlet.gives(item)).map(({ into }) => into);
    return leadsTo(from, item, to, closed);
  }

  /**
   * The first jam there is. The Engine takes other items at each stage, and a Gate takes all of them
   * once it is built up, so neither is looked at. For a Gate, there is `gateBlocker`. A Lab takes other
   * records as soon as the player chooses another technology.
   */
  jam(): Jam | null {
    for (const [id, node] of this.#belts) {
      const to = this.#jamAt(node.ready(), [node.out]);
      if (to) return { ...to, holder: id };
    }
    for (const [id, buffers] of [
      ...[...this.#splitters].map(([id, buffer]) => [id, [buffer]] as const),
      ...this.#junctions,
    ])
      for (const buffer of buffers) {
        const to = this.#jamAt(buffer.ready(), buffer.outs);
        if (to) return { ...to, holder: id };
      }
    return null;
  }

  /**
   * What a Gate refuses while it is being built up, if a part that it lacks can only come through
   * there. If all of them come another way, the Gate will soon take what waits.
   */
  gateBlocker(): ItemId | null {
    const isGate: Destination = ({ type }) => type === 'gate';
    const refused = new Map<Place, ItemId>();
    const gates = new Set<GateState>();
    const check = (place: Place, outs: readonly (Target | null)[]) => {
      const item = place.ready();
      if (item === null || outs.some((out) => out && wants(out, item))) return;
      for (const out of outs) {
        if (out?.kind !== 'receiver' || out.receiver.type !== 'gate') continue;
        refused.set(place, item);
        gates.add(out.receiver);
      }
    };
    for (const node of this.#belts.values()) check(node, [node.out]);
    for (const buffer of this.#bufferOrder) check(buffer, buffer.outs);
    if (refused.size === 0) return null;
    const places = [...refused.keys()];
    const comes = (part: ItemId, closed: readonly Place[]) => {
      const without = new Set(closed);
      return this.isTravelling(part, isGate, without) || this.isLinked(part, isGate, without);
    };
    // The searches go through all conveyors, so only for what is missing.
    const parts = ITEM_IDS.filter((item) =>
      [...gates].some((gate) => partsMissing(gate, item) > 0),
    );
    for (const part of parts) {
      if (comes(part, places)) continue;
      for (const [place, item] of refused)
        if (
          comes(
            part,
            places.filter((other) => other !== place),
          )
        )
          return item;
    }
    return null;
  }

  #jamAt(item: ItemId | null, outs: readonly (Target | null)[]): Omit<Jam, 'holder'> | null {
    if (item === null || outs.some((out) => out && wants(out, item))) return null;
    if (outs.some((out) => out?.kind === 'receiver' && out.receiver.type === 'gate')) return null;
    for (const out of outs) {
      if (out?.kind !== 'receiver') continue;
      if (out.receiver.type === 'engine' || out.receiver.type === 'research_lab') continue;
      const { receiver, port } = out;
      const isHere: Destination = (other, at) => other.id === receiver.id && at === port;
      if (ITEM_IDS.some((other) => wants(out, other) && this.isTravelling(other, isHere)))
        return { item, to: receiver.type };
    }
    return null;
  }

  /**
   * One tick. First all belts move, downstream first, so that a full line moves as one. Then items
   * are handed over. As nothing moves any more, it is certain who is ready, and merges are fair.
   */
  step(statistics: Statistics): void {
    const capacities = this.#capacities();
    for (const node of this.#beltOrder) moveBelt(node);

    // Buffers first: they make room for the conveyors behind them.
    for (const buffer of this.#bufferOrder) {
      const item = buffer.ready();
      if (item === null) continue;
      for (let i = 0; i < buffer.outs.length; i++) {
        const turn = (buffer.turn + i) % buffer.outs.length;
        const out = buffer.outs[turn];
        if (!out || !handOver(out, item, 0, statistics, capacities)) continue;
        buffer.clear();
        buffer.turn = (turn + 1) % buffer.outs.length;
        break;
      }
    }
    for (const node of this.#beltOrder) {
      const item = node.ready();
      if (item === null || !node.out) continue;
      if (!handOver(node.out, item, node.moved[0] ?? 0, statistics, capacities)) continue;
      node.belt.items.shift();
      node.moved.shift();
    }
    for (const outlet of this.#outlets) {
      const item = outlet.ready();
      if (item !== null && handOver(outlet.into, item, 0, statistics, capacities)) outlet.remove();
    }
  }

  #sortBelts(): void {
    const upstream = new Map<BeltNode, BeltNode[]>();
    for (const node of this.#belts.values()) {
      if (node.out?.kind !== 'belt') continue;
      const list = upstream.get(node.out.node) ?? [];
      list.push(node);
      upstream.set(node.out.node, list);
    }
    const reached = new Set<BeltNode>();
    const reachFrom = (start: BeltNode) => {
      const stack = [start];
      for (let node = stack.pop(); node; node = stack.pop()) {
        if (reached.has(node)) continue;
        reached.add(node);
        this.#beltOrder.push(node);
        stack.push(...(upstream.get(node) ?? []));
      }
    };

    for (const node of this.#belts.values()) if (node.out?.kind !== 'belt') reachFrom(node);
    // What is left runs into a loop. Start each loop at its lowest ID.
    for (const node of this.#belts.values()) {
      if (reached.has(node)) continue;
      const seen = new Set<BeltNode>();
      let inLoop = node;
      while (!seen.has(inLoop)) {
        seen.add(inLoop);
        inLoop = following(inLoop) ?? inLoop;
      }
      let lowest = inLoop;
      for (let n = following(inLoop); n && n !== inLoop; n = following(n)) {
        if (n.belt.id < lowest.belt.id) lowest = n;
      }
      reachFrom(lowest);
    }
  }

  #sortBuffers(): void {
    const reached = new Set<Buffer>();
    const all = [...this.#splitters.entries(), ...this.#junctions.entries()]
      .sort(([a], [b]) => a - b)
      .flatMap(([, buffers]) => buffers);
    for (const start of all) {
      // Depth first without recursion: a buffer is listed once everything it feeds has been.
      const stack: { buffer: Buffer; next: number }[] = [];
      const enter = (buffer: Buffer) => {
        if (reached.has(buffer)) return;
        reached.add(buffer);
        stack.push({ buffer, next: 0 });
      };
      enter(start);
      for (let top = stack.at(-1); top; top = stack.at(-1)) {
        const out = top.buffer.outs[top.next++];
        if (out?.kind === 'buffer') enter(out.buffer);
        else if (top.next > top.buffer.outs.length) {
          this.#bufferOrder.push(top.buffer);
          stack.pop();
        }
      }
    }
  }
}

const following = (node: BeltNode) => (node.out?.kind === 'belt' ? node.out.node : null);

function beltNode(belt: ConveyorState): BeltNode {
  return {
    belt,
    out: null,
    feeders: [null, null, null],
    moved: belt.items.map(() => 0),
    ready() {
      const [front] = belt.items;
      return front?.pos === TILE_LENGTH ? front.item : null;
    },
  };
}

function splitter(state: SplitterState): Buffer {
  return {
    outs: [],
    get turn() {
      return state.nextOutput;
    },
    set turn(turn) {
      state.nextOutput = turn as Side;
    },
    ready: () => state.item,
    isFree: () => state.item === null,
    put: (item) => (state.item = item),
    clear: () => (state.item = null),
  };
}

function junctionLane(state: JunctionState, direction: Rotation): Buffer {
  const lane = (direction % 2) as 0 | 1;
  return {
    outs: [],
    turn: 0,
    ready() {
      const held = state.lanes[lane];
      return held?.direction === direction ? held.item : null;
    },
    isFree: () => state.lanes[lane] === null,
    put: (item) => (state.lanes[lane] = { item, direction }),
    clear: () => (state.lanes[lane] = null),
  };
}

function outletOf(building: BuildingState): Omit<Outlet, 'into'> | null {
  if (building.type === 'storage') {
    return {
      ready: () => building.items[0] ?? null,
      gives: (item) => building.items[0] === item,
      remove: () => void building.items.shift(),
    };
  }
  if (building.type === 'barge_pad') {
    const { incoming } = building;
    return {
      ready: () => incoming[0] ?? null,
      gives: (item) =>
        (building.barge !== null && isImported(item)) ||
        incoming.includes(item) ||
        !!building.barge?.cargo.includes(item),
      remove: () => void incoming.shift(),
    };
  }
  if (!isMachineType(building.type)) return null;
  const machine = building as MachineState;
  const ready = () => itemEntries(machine.output)[0]?.[0] ?? null;
  return {
    ready,
    gives: (item) => RECIPES[machine.recipeId ?? '']?.output.item === item,
    remove() {
      const item = ready();
      if (item) addItems(machine.output, item, -1);
    },
  };
}

/** The side by which items moving in a direction enter a conveyor, or `null` if head-on. */
function sideEntered(belt: ConveyorState, direction: number): Side | null {
  const turn = (direction - belt.rotation + 4) % 4;
  if (turn === 0) return 0;
  if (turn === 1) return 1;
  return turn === 3 ? 2 : null;
}

function hasRoomAtEntry({ belt }: BeltNode): boolean {
  const last = belt.items.at(-1);
  return !last || last.pos >= SPACING;
}

function moveBelt(node: BeltNode): void {
  const { belt, moved } = node;
  const lastAhead = following(node)?.belt.items.at(-1);
  let limit = lastAhead
    ? Math.min(TILE_LENGTH, lastAhead.pos + TILE_LENGTH - SPACING)
    : TILE_LENGTH;
  belt.items.forEach((item, i) => {
    // Never backwards, even if a merge has just put an item close ahead.
    const pos = Math.max(item.pos, Math.min(item.pos + SPEED, limit));
    moved[i] = pos - item.pos;
    item.pos = pos;
    limit = pos - SPACING;
  });
}

/** Tries to hand an item to a target. `moved` is how far it moved in this tick. */
function handOver(
  target: Target,
  item: ItemId,
  moved: number,
  statistics: Statistics,
  capacities: Capacities,
): boolean {
  if (target.kind === 'receiver') return receive(target, item, statistics, capacities);
  if (target.kind === 'buffer') {
    if (!target.buffer.isFree()) return false;
    target.buffer.put(item);
    return true;
  }
  const { node, side } = target;
  if (!hasRoomAtEntry(node)) return false;
  // Whoever's turn comes earlier goes first, if ready.
  for (let i = node.belt.nextInput; i !== side; i = ((i + 1) % 3) as Side) {
    if (node.feeders[i]?.ready()) return false;
  }
  node.belt.items.push({ item, pos: 0, from: side });
  node.moved.push(moved);
  node.belt.nextInput = ((side + 1) % 3) as Side;
  return true;
}

function receive(
  { receiver, port, research }: Extract<Target, { kind: 'receiver' }>,
  item: ItemId,
  statistics: Statistics,
  capacities: Capacities,
): boolean {
  switch (receiver.type) {
    case 'engine':
      return feedEngine(receiver, item, statistics);
    case 'gate':
      return feedGate(receiver, item, capacities.cargo);
    case 'core':
      addItems(receiver.stock, item, 1);
      return true;
    case 'storage':
      if (receiver.items.length >= STORAGE_CAPACITY) return false;
      receiver.items.push(item);
      return true;
    case 'generator':
    case 'infernal_generator':
      return acceptFuel(receiver, item);
    case 'heater':
      return acceptHeat(receiver, item);
    case 'barge_pad':
      return isFuelPort(receiver, port)
        ? acceptBargeFuel(receiver, item)
        : acceptCargo(receiver, item, capacities.load);
    case 'research_lab':
      return research.accept(receiver, item);
    default:
      return acceptItem(receiver, item);
  }
}

/** Follows the item downstream from some places, until it meets such a building. */
function leadsTo(
  from: readonly (Target | null)[],
  item: ItemId,
  to: Destination,
  /** Nothing gets through these. */
  closed: ReadonlySet<Place>,
): boolean {
  const seen = new Set(closed);
  const stack = [...from];
  while (stack.length > 0) {
    const target = stack.pop();
    if (!target) continue;
    if (target.kind === 'receiver') {
      if (to(target.receiver, target.port) && wants(target, item)) return true;
      continue;
    }
    const place = target.kind === 'belt' ? target.node : target.buffer;
    if (seen.has(place)) continue;
    seen.add(place);
    if (target.kind === 'belt') stack.push(target.node.out);
    else stack.push(...target.buffer.outs);
  }
  return false;
}

/** Whether a target takes the item, now or once there is room. */
export function wants(target: Target, item: ItemId): boolean {
  if (target.kind !== 'receiver') return true;
  const { receiver, port, research } = target;
  switch (receiver.type) {
    case 'engine':
      return engineRoomFor(receiver, item) > 0;
    case 'gate':
      return isGateBuilt(receiver) || partsMissing(receiver, item) > 0;
    case 'core':
    case 'storage':
      return true;
    case 'barge_pad':
      return !isFuelPort(receiver, port) || item === BARGE.fuel;
    case 'heater':
      return item === HEATER.fuel;
    case 'generator':
    case 'infernal_generator':
      return burns(receiver, item);
    case 'research_lab':
      return research.uses(item);
    default:
      return usesItem(receiver, item);
  }
}
