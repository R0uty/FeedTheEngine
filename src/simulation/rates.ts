import { ITEM_IDS, type ItemCounts, type ItemId } from '../shared/items';
import type { ItemRate } from '../shared/hud';
import type { GateState, State, Statistics } from './state';

const TICKS_PER_MINUTE = 1200;
const SAMPLE_EVERY = 20;
const SAMPLES = TICKS_PER_MINUTE / SAMPLE_EVERY;

interface Sample {
  tick: number;
  produced: number[];
  consumed: number[];
  delivered: number[];
  /** What a Gate was built up with. */
  built: number[];
  /** What the Core held. */
  stock: number[];
}

export interface LastMinute {
  made: number;
  /** Taken by the Engine. */
  fed: number;
  /** Taken by the Gate to be built up with. */
  built: number;
  /** What the Core gained, less what it paid out. */
  stored: number;
}

/** Production over the last minute. Watches the lifetime counts; neither state nor saved. */
export class RateMeter {
  readonly #samples: Sample[] = [];

  watch({ tick, statistics, planets }: State, stock: Readonly<ItemCounts>): void {
    if (tick % SAMPLE_EVERY !== 0) return;
    const gate = planets.home.buildings.find((entry): entry is GateState => entry.type === 'gate');
    this.#samples.push(sample(tick, statistics, stock, gate?.built ?? {}));
    if (this.#samples.length > SAMPLES + 1) this.#samples.shift();
  }

  /** What happened to an item in the last minute, or `null` before a whole minute was seen. */
  lastMinute(item: ItemId): LastMinute | null {
    const [first, last] = [this.#samples[0], this.#samples.at(-1)];
    if (!first || !last || this.#samples.length <= SAMPLES) return null;
    const i = ITEM_IDS.indexOf(item);
    const change = (kind: 'produced' | 'delivered' | 'built' | 'stock') =>
      (last[kind][i] ?? 0) - (first[kind][i] ?? 0);
    return {
      made: change('produced'),
      fed: change('delivered'),
      built: change('built'),
      stored: change('stock'),
    };
  }

  /** Items per minute, leaving out those that neither came nor went. */
  get rates(): ItemRate[] {
    const [first, last] = [this.#samples[0], this.#samples.at(-1)];
    if (!first || !last || last.tick === first.tick) return [];
    const perMinute = (from = 0, to = 0) =>
      Math.round(((to - from) * TICKS_PER_MINUTE) / (last.tick - first.tick));
    return ITEM_IDS.map((item, i) => ({
      item,
      produced: perMinute(first.produced[i], last.produced[i]),
      consumed: perMinute(first.consumed[i], last.consumed[i]),
    })).filter(({ produced, consumed }) => produced > 0 || consumed > 0);
  }
}

function sample(
  tick: number,
  statistics: Statistics,
  stock: Readonly<ItemCounts>,
  built: Readonly<ItemCounts>,
): Sample {
  const { extracted, crafted, consumed, delivered } = statistics;
  return {
    tick,
    produced: ITEM_IDS.map((item) => (extracted[item] ?? 0) + (crafted[item] ?? 0)),
    consumed: ITEM_IDS.map((item) => (consumed[item] ?? 0) + (delivered[item] ?? 0)),
    delivered: ITEM_IDS.map((item) => delivered[item] ?? 0),
    built: ITEM_IDS.map((item) => built[item] ?? 0),
    stock: ITEM_IDS.map((item) => stock[item] ?? 0),
  };
}
