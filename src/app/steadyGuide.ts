import type { GuideStep } from '../shared/guide';

const HOLD_MS = 3000;

/** Judged by rates, which can waver around a limit. */
const byRates = ({ kind }: GuideStep) => kind === 'more' || kind === 'divert';
/** Nothing urgent, so it can wait. */
const calm = ({ kind }: GuideStep) =>
  kind === 'research' || kind === 'feeding' || kind === 'wait' || kind === 'on_the_way';

/** Keeps the line of the guide from flickering between two hints. */
export class SteadyGuide {
  #shown: GuideStep | null = null;
  #next: { key: string; sinceMs: number } | null = null;

  show(step: GuideStep, nowMs: number): GuideStep {
    const shown = this.#shown;
    const key = JSON.stringify(step);
    if (
      shown &&
      key !== JSON.stringify(shown) &&
      (byRates(step) || (byRates(shown) && calm(step)))
    ) {
      if (this.#next?.key !== key) this.#next = { key, sinceMs: nowMs };
      if (nowMs - this.#next.sinceMs < HOLD_MS) return shown;
    }
    this.#next = null;
    this.#shown = step;
    return step;
  }
}
