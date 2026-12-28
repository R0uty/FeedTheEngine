import { ahead, inputPorts, outputPort } from '../world/ports';
import { feedEngine } from './engine';
import { acceptItem } from './machines';
import {
  itemEntries,
  type BuildingState,
  type ConveyorState,
  type EngineState,
  type MachineState,
  type Side,
  type Statistics,
} from './state';

// Belt rules and constants: docs/SIMULATION.md.
export const TILE_LENGTH = 256;
const SPACING = 64;
const SPEED = 16;

type Receiver = MachineState | EngineState;

export interface BeltNode {
  readonly belt: ConveyorState;
  next: BeltNode | null;
  /** The side of `next` this belt feeds. */
  side: Side;
  receiver: Receiver | null;
  /** What feeds the rear, left and right. */
  readonly feeders: [Feeder, Feeder, Feeder];
  /** How far each item moved in the last tick, in the order of `belt.items`. For smooth drawing. */
  readonly moved: number[];
  processedAt: number;
}

interface MachineOutput {
  readonly machine: MachineState;
  readonly into: BeltNode;
  readonly side: Side;
}

type Feeder = BeltNode | MachineOutput | null;

/** How belts and machines connect. Derived from the state whenever a building changes. */
export class LogisticsNetwork {
  readonly #nodes = new Map<number, BeltNode>();
  /** Where processing starts: the last belt of each line, and one belt of each loop. */
  readonly #starts: BeltNode[] = [];
  #pass = 0;

  constructor(
    buildings: readonly BuildingState[],
    buildingAt: (x: number, y: number) => BuildingState | undefined,
  ) {
    for (const belt of buildings) {
      if (belt.type !== 'conveyor') continue;
      this.#nodes.set(belt.id, {
        belt,
        next: null,
        side: 0,
        receiver: null,
        feeders: [null, null, null],
        moved: belt.items.map(() => 0),
        processedAt: 0,
      });
    }

    for (const node of this.#nodes.values()) {
      const { rotation } = node.belt;
      const tile = ahead(node.belt, rotation);
      const target = buildingAt(tile.x, tile.y);
      if (target?.type === 'conveyor') {
        const side = sideEntered(target, rotation);
        const next = this.#nodes.get(target.id);
        if (side === null || !next) continue;
        node.next = next;
        node.side = side;
        next.feeders[side] = node;
      } else if (target?.type === 'engine') {
        node.receiver = target;
      } else if (target) {
        const { x, y } = node.belt;
        const meetsPort = inputPorts(target).some(
          (port) => port.x === x && port.y === y && port.direction === rotation,
        );
        if (meetsPort) node.receiver = target;
      }
    }

    for (const machine of buildings) {
      if (machine.type !== 'extractor' && machine.type !== 'furnace') continue;
      const port = outputPort(machine);
      if (!port) continue;
      const target = buildingAt(port.x, port.y);
      if (target?.type !== 'conveyor') continue;
      const side = sideEntered(target, port.direction);
      const into = this.#nodes.get(target.id);
      if (side !== null && into) into.feeders[side] = { machine, into, side };
    }

    this.#findStarts();
  }

  node(id: number): BeltNode | undefined {
    return this.#nodes.get(id);
  }

  /** Moves everything by one tick, downstream first, so that a full line moves as one. */
  step(statistics: Statistics): void {
    this.#pass += 1;
    const stack: NonNullable<Feeder>[] = [];
    for (const start of this.#starts) {
      stack.push(start);
      for (let node = stack.pop(); node; node = stack.pop()) {
        if ('machine' in node) {
          unload(node);
          continue;
        }
        if (node.processedAt === this.#pass) continue;
        node.processedAt = this.#pass;
        moveBelt(node, statistics);
        // Pushed in reverse: the side whose turn it is must come off the stack first.
        for (let i = 2; i >= 0; i--) {
          const feeder = node.feeders[((node.belt.nextInput + i) % 3) as Side];
          if (feeder) stack.push(feeder);
        }
      }
    }
  }

  #findStarts(): void {
    const reached = new Set<BeltNode>();
    const reachFrom = (start: BeltNode) => {
      this.#starts.push(start);
      const stack = [start];
      for (let node = stack.pop(); node; node = stack.pop()) {
        if (reached.has(node)) continue;
        reached.add(node);
        for (const feeder of node.feeders) if (feeder && 'belt' in feeder) stack.push(feeder);
      }
    };

    for (const node of this.#nodes.values()) if (!node.next) reachFrom(node);
    // What is left runs into a loop. Start each loop at its lowest ID.
    for (const node of this.#nodes.values()) {
      if (reached.has(node)) continue;
      const seen = new Set<BeltNode>();
      let inLoop = node;
      while (!seen.has(inLoop)) {
        seen.add(inLoop);
        inLoop = inLoop.next ?? inLoop;
      }
      let lowest = inLoop;
      for (let n = inLoop.next; n && n !== inLoop; n = n.next) {
        if (n.belt.id < lowest.belt.id) lowest = n;
      }
      reachFrom(lowest);
    }
  }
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

function moveBelt(node: BeltNode, statistics: Statistics): void {
  const { belt, next, moved } = node;
  const { items } = belt;
  const lastAhead = next?.belt.items.at(-1);
  let limit = lastAhead
    ? Math.min(TILE_LENGTH, lastAhead.pos + TILE_LENGTH - SPACING)
    : TILE_LENGTH;
  items.forEach((item, i) => {
    // Never backwards, even if a merge has just put an item close ahead.
    const pos = Math.max(item.pos, Math.min(item.pos + SPEED, limit));
    moved[i] = pos - item.pos;
    item.pos = pos;
    limit = pos - SPACING;
  });

  const front = items[0];
  if (front?.pos !== TILE_LENGTH) return;
  if (next) {
    if (!hasRoomAtEntry(next)) return;
    front.pos = 0;
    front.from = node.side;
    next.belt.items.push(front);
    next.moved.push(moved[0] ?? 0);
    next.belt.nextInput = ((node.side + 1) % 3) as Side;
  } else {
    const { receiver } = node;
    if (!receiver) return;
    const taken =
      receiver.type === 'engine'
        ? feedEngine(receiver, front.item, statistics)
        : acceptItem(receiver, front.item);
    if (!taken) return;
  }
  items.shift();
  moved.shift();
}

function unload({ machine, into, side }: MachineOutput): void {
  const [ready] = itemEntries(machine.output);
  if (!ready || !hasRoomAtEntry(into)) return;
  const [item, count] = ready;
  machine.output[item] = count - 1;
  into.belt.items.push({ item, pos: 0, from: side });
  into.moved.push(0);
  into.belt.nextInput = ((side + 1) % 3) as Side;
}
