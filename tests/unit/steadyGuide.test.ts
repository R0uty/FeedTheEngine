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

test('what follows from an action of the player is shown at once', () => {
  const guide = new SteadyGuide();
  expect(guide.show(more, 0)).toEqual(more);
  expect(guide.show(lead, 200)).toEqual(lead);
  expect(guide.show(research, 400)).toEqual(research);
});
