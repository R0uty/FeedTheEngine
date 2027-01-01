import { expect, test } from 'vitest';
import { SteadyGuide } from '../../src/app/steadyGuide';
import type { GuideStep } from '../../src/shared/guide';
import { Simulation } from '../../src/simulation/simulation';
import { play, TICKS_PER_MINUTE } from '../play';
import { THROUGH_THE_GATE, TO_THE_GATE } from '../playthrough';
import { SEED } from './factory';

/** The iron field by the start of the square map. */
const [X, Y] = [130, 109];
const UNTIL = 36 * TICKS_PER_MINUTE;

class Enough extends Error {}

/** Writes down every second what the guide says once the iron is exhausted. */
class Listening extends Simulation {
  readonly heard: { minutes: number; step: GuideStep }[] = [];
  /** What the line above the build bar showed, one entry for each change. */
  readonly shown: { minutes: number; kind: GuideStep['kind'] }[] = [];
  readonly #steady = new SteadyGuide();
  #emptySince: number | null = null;

  override tick(): void {
    super.tick();
    const { tick } = this.state;
    if (tick > UNTIL) throw new Enough();
    // As often as the interface asks at normal speed.
    if (tick % 4 > 0 || this.fields?.isEmpty(X, Y) !== true) return;
    this.#emptySince ??= tick;
    const minutes = (tick - this.#emptySince) / TICKS_PER_MINUTE;
    const step = this.guide;
    const { kind } = this.#steady.show(step, tick * 50);
    if (this.shown.at(-1)?.kind !== kind) this.shown.push({ minutes, kind });
    if (tick % 20 === 0) this.heard.push({ minutes, step });
  }
}

test('whoever builds no second field of iron is soon told which way there is one', () => {
  const { state } = new Simulation({ seed: SEED, map: 'square', rules: 'journey' });
  // So that the Engine gets to its fifth stage on what is left of the iron.
  const technologies = ['sharper_drills', 'hotter_fires', 'cast_cogs', 'tighter_gears'] as const;
  const simulation = new Listening({ ...state, technologies: [...technologies] });
  // Nor is there a Research Lab, which would use up some of the iron.
  const careless = [...TO_THE_GATE, ...THROUGH_THE_GATE]
    .filter(({ low, name }) => !low && name !== 'The Research Lab')
    .map((chapter) => ({
      ...chapter,
      actions: chapter.actions.filter((action) => action.do !== 'research'),
    }));
  expect(() => {
    play(simulation, () => undefined, careless, 0, 6);
  }).toThrow(Enough);
  const { heard } = simulation;
  // From the last iron plates for the steel of stage 4 to a Deep Extractor in stage 5.
  expect(heard.at(-1)?.minutes).toBeGreaterThan(12);
  expect(simulation.engineProgress.stage).toBe(4);
  const isWay = ({ step }: (typeof heard)[number]) =>
    step.kind === 'explore' && step.item === 'iron_ore';
  expect(heard.find(isWay)?.minutes).toBeLessThan(1);
  // Steel at 3 a minute is not "on its way" while the wait for it would take longer than five.
  const others = heard.filter((entry) => !isWay(entry));
  for (const { step } of others) expect(step).toMatchObject({ kind: 'collect', item: 'steel' });
  expect(others.length / 60).toBeLessThan(5);
  // At that limit the guide wavers, but the line does not.
  const changes = simulation.shown.map(({ minutes, kind }) => `${minutes.toFixed(2)} ${kind}`);
  console.info(changes.join('\n'));
  // First the way, then the wait for the steel, and the way again once the steel is there.
  expect(simulation.shown.map(({ kind }) => kind).slice(-3)).toEqual([
    'explore',
    'collect',
    'explore',
  ]);
  expect(changes.length).toBeLessThan(6);
}, 60_000);
