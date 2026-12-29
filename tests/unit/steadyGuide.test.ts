import { expect, test } from 'vitest';
import { SteadyGuide } from '../../src/app/steadyGuide';
import type { GuideStep } from '../../src/shared/guide';

const more: GuideStep = { kind: 'more', building: 'furnace', item: 'iron_plate' };
const research: GuideStep = { kind: 'research', insight: 1 };
const lead: GuideStep = { kind: 'lead', item: 'iron_ore', to: 'furnace' };

test('hints that alternate do not flicker', () => {
  const guide = new SteadyGuide();
  expect(guide.show(research, 0)).toEqual(research);
  for (let ms = 200; ms < 20_000; ms += 200)
    expect(guide.show(ms % 2000 < 1000 ? more : research, ms)).toEqual(research);
});

test('a hint that lasts is shown, and does not vanish for a moment', () => {
  const guide = new SteadyGuide();
  guide.show(research, 0);
  expect(guide.show(more, 1000)).toEqual(research);
  expect(guide.show({ ...more }, 3900)).toEqual(research);
  expect(guide.show({ ...more }, 4000)).toEqual(more);
  expect(guide.show(research, 4200)).toEqual(more);
  expect(guide.show(more, 5200)).toEqual(more);
});

test('a hint that counts is the same one, whatever it counts', () => {
  const guide = new SteadyGuide();
  const low = (left: number): GuideStep => ({
    kind: 'field_low',
    item: 'iron_ore',
    left,
    holds: 3600,
  });
  guide.show(more, 0);
  for (let ms = 200; ms < 3200; ms += 200)
    expect(guide.show(low(700 - ms / 200), ms)).toEqual(more);
  expect(guide.show(low(600), 3200)).toEqual(low(600));
  expect(guide.show(low(599), 3400)).toEqual(low(599));
});

test('what follows from an action of the player is shown at once', () => {
  const guide = new SteadyGuide();
  expect(guide.show(more, 0)).toEqual(more);
  expect(guide.show(lead, 200)).toEqual(lead);
  expect(guide.show(research, 400)).toEqual(research);
});

test('a shortage of power that comes and goes stays on the screen', () => {
  const guide = new SteadyGuide();
  const short: GuideStep = { kind: 'more_power', building: 'generator' };
  guide.show(research, 0);
  expect(guide.show(short, 200)).toEqual(short);
  for (let ms = 400; ms < 20_000; ms += 200)
    expect(guide.show(ms % 6000 < 2000 ? short : ms % 6000 < 4000 ? more : research, ms)).toEqual(
      short,
    );
  // Once there is enough for a while, it goes, whatever comes next.
  expect(guide.show(research, 20_000)).toEqual(short);
  for (let ms = 20_200; ms < 31_000; ms += 200) guide.show(ms % 2000 < 1000 ? more : research, ms);
  expect(guide.show(research, 31_000)).toEqual(research);
  // What the player does counts at once.
  guide.show(short, 40_000);
  expect(guide.show(lead, 40_200)).toEqual(lead);
});
