import type { GuideStep } from '../shared/guide';

const HOLD_MS = 3000;
/** Demand goes up and down with every craft, so a small shortage comes and goes. */
const HOLD_SHORTAGE_MS = 10_000;

/** Judged by rates, which can waver around a limit. */
const byRates = ({ kind }: GuideStep) => kind === 'more' || kind === 'divert';
/** Nothing urgent, so it can wait. */
const calm = ({ kind }: GuideStep) =>
  kind === 'ward' ||
  kind === 'field_low' ||
  kind === 'field_empty' ||
  kind === 'build_up' ||
  kind === 'load' ||
  kind === 'research' ||
  kind === 'feeding' ||
  kind === 'wait' ||
  kind === 'on_the_way';

/** What is counted in a calm hint changes all the time, and does not make it another one. */
const keyOf = (step: GuideStep) =>
  JSON.stringify(calm(step) ? { ...step, left: 0, have: 0, count: 0 } : step);

/** Keeps the line of the guide from flickering between two hints. */
export class SteadyGuide {
  #shown: GuideStep | null = null;
  #next: { key: string; sinceMs: number } | null = null;
  /** When power was last short. */
  #shortMs = -Infinity;

  show(step: GuideStep, nowMs: number): GuideStep {
    const shown = this.#shown;
    if (step.kind === 'more_power') this.#shortMs = nowMs;
    else if (
      shown?.kind === 'more_power' &&
      (byRates(step) || calm(step)) &&
      nowMs - this.#shortMs < HOLD_SHORTAGE_MS
    )
      return shown;

    const key = keyOf(step);
    if (
      shown &&
      shown.kind !== 'more_power' &&
      key !== keyOf(shown) &&
      (byRates(step) ||
        // The way changes with everything the player builds. That is shown at once.
        (step.kind === 'explore' && shown.kind !== 'explore') ||
        (byRates(shown) && calm(step)))
    ) {
      if (this.#next?.key !== key) this.#next = { key, sinceMs: nowMs };
      if (nowMs - this.#next.sinceMs < HOLD_MS) return shown;
    }
    this.#next = null;
    this.#shown = step;
    return step;
  }
}
