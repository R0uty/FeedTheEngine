import { ITEM_IDS } from '../shared/items';
import type { ItemRate } from '../shared/hud';
import type { State, Statistics } from './state';

const TICKS_PER_MINUTE = 1200;
const SAMPLE_EVERY = 20;
const SAMPLES = TICKS_PER_MINUTE / SAMPLE_EVERY;

interface Sample {
  tick: number;
  produced: number[];
  consumed: number[];
}

/** Production over the last minute. Watches the lifetime counts; neither state nor saved. */
export class RateMeter {
  readonly #samples: Sample[] = [];

  watch({ tick, statistics }: State): void {
    if (tick % SAMPLE_EVERY !== 0) return;
    this.#samples.push(sample(tick, statistics));
    if (this.#samples.length > SAMPLES + 1) this.#samples.shift();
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

function sample(tick: number, statistics: Statistics): Sample {
  const { extracted, crafted, consumed, delivered } = statistics;
  return {
    tick,
    produced: ITEM_IDS.map((item) => (extracted[item] ?? 0) + (crafted[item] ?? 0)),
    consumed: ITEM_IDS.map((item) => (consumed[item] ?? 0) + (delivered[item] ?? 0)),
  };
}
