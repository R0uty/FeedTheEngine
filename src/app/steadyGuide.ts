import type { GuideStep } from '../shared/guide';

const HOLD_MS = 3000;
/** Demand goes up and down with every craft, so a small shortage comes and goes. */
const HOLD_SHORTAGE_MS = 10_000;
/** A wait has to stay short enough for so long before it takes the place of what would shorten it. */
const HOLD_WAIT_MS = 20_000;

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

/** The same advice, wherever it starts from and whatever it counts. */
const isAlike = (a: GuideStep, b: GuideStep) => {
  const about = (step: GuideStep) => [
    step.kind,
    'item' in step && step.item,
    'building' in step && step.building,
    'to' in step && step.to,
  ];
  return JSON.stringify(about(a)) === JSON.stringify(about(b));
};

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

    // A wait and what would shorten it, by turns.
    const instead = shown && step.kind === 'collect' ? step.instead : undefined;
    const isWait = !!shown && !!instead && isAlike(instead, shown);
    if (isWait || (shown?.kind === 'collect' && shown.instead && isAlike(shown.instead, step))) {
      const turn = `to ${step.kind}`;
      if (this.#next?.key !== turn) this.#next = { key: turn, sinceMs: nowMs };
      if (nowMs - this.#next.sinceMs < (isWait ? HOLD_WAIT_MS : HOLD_SHORTAGE_MS)) {
        // The way there changes with everything the player builds.
        if (isWait) this.#shown = instead;
        return this.#shown ?? step;
      }
      this.#next = null;
      this.#shown = step;
      return step;
    }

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
