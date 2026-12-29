import { expect, test } from 'vitest';
import type { GuideStep } from '../../src/shared/guide';
import { Simulation } from '../../src/simulation/simulation';
import { play, TICKS_PER_MINUTE } from '../play';
import { JOURNEY } from '../playthrough';
import { SEED } from './factory';

/** The iron field by the start of the square map. */
const [X, Y] = [130, 109];
const UNTIL = 36 * TICKS_PER_MINUTE;

class Enough extends Error {}

/** Writes down every second what the guide says once the iron is exhausted. */
class Listening extends Simulation {
  readonly heard: { minutes: number; step: GuideStep }[] = [];
  #emptySince: number | null = null;

  override tick(): void {
    super.tick();
    const { tick } = this.state;
    if (tick > UNTIL) throw new Enough();
    if (tick % 20 > 0 || this.fields?.isEmpty(X, Y) !== true) return;
    this.#emptySince ??= tick;
    this.heard.push({ minutes: (tick - this.#emptySince) / TICKS_PER_MINUTE, step: this.guide });
  }
}

test('whoever builds no second field of iron is soon told which way there is one', () => {
  const simulation = new Listening({ seed: SEED, map: 'square', rules: 'journey' });
  const careless = JOURNEY.filter(({ low }) => !low);
  expect(() => {
    play(simulation, () => undefined, careless, 0, 6);
  }).toThrow(Enough);
  const { heard } = simulation;
  // From the last iron plates for the steel of stage 4 into the wait for a Deep Extractor in stage 5.
  expect(heard.at(-1)?.minutes).toBeGreaterThan(12);
  expect(simulation.engineProgress.stage).toBe(4);
  const isWay = ({ step }: (typeof heard)[number]) =>
    step.kind === 'explore' && step.item === 'iron_ore';
  expect(heard.find(isWay)?.minutes).toBeLessThan(1);
  // Steel at 3 a minute is not "on its way" while the wait for it would take longer than five.
  const others = heard.filter((entry) => !isWay(entry));
  for (const { step } of others) expect(step).toMatchObject({ kind: 'collect', item: 'steel' });
  expect(others.length / 60).toBeLessThan(5);
  const [first] = others;
  console.info(`After ${first?.minutes.toFixed(1)} minutes it is worth waiting for steel`);
}, 60_000);
