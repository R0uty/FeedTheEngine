import { expect, test } from 'vitest';
import { COUNTDOWN_TICKS, STARTER_KIT } from '../../src/data/journey';
import { countdownText, kitLack, overloadQuestion } from '../../src/ui/Departure';

test('the countdown reaches 0:00 only when the time is up', () => {
  expect(countdownText(COUNTDOWN_TICKS)).toBe('1:00');
  expect(countdownText(840)).toBe('0:42');
  expect(countdownText(839)).toBe('0:42');
  expect(countdownText(1)).toBe('0:01');
  expect(countdownText(0)).toBe('0:00');
});

test('the question counts all of the cargo', () => {
  expect(
    overloadQuestion([
      { item: 'steel', count: 800 },
      { item: 'cog', count: 200 },
    ]),
  ).toBe(
    'The planet will not remain. 1,000 items in the Gate and the starter kit come along. All else is written off.',
  );
  expect(overloadQuestion([])).toContain(' 0 items in the Gate ');
  expect(overloadQuestion([{ item: 'cog', count: 1 }])).toContain(' 1 item in the Gate ');
});

test('says what the Core lacks for the starter kit', () => {
  const stock = Object.entries({ ...STARTER_KIT, cog: 60, coal: 5 }).map(([item, count]) => ({
    item: item as 'cog',
    count,
  }));
  expect(kitLack(stock)).toEqual({ cog: 40 });
  expect(kitLack([])).toEqual(STARTER_KIT);
});
