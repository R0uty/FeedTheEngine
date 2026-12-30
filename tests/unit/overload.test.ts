import { expect, test } from 'vitest';
import { systemAround } from '../../src/world/system';
import { COUNTDOWN_TICKS, STARTER_KIT } from '../../src/data/journey';
import { summaryOf } from '../../src/app/arrival';
import { Simulation } from '../../src/simulation/simulation';
import { describeNotice } from '../../src/ui/Saves';
import { countdownText, kitLack, overloadQuestion, summaryLines } from '../../src/ui/Departure';
import { editState } from './factory';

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

test('the report tells what the last planet gave', () => {
  const start = new Simulation({ seed: 5, map: 'round', rules: 'journey' });
  expect(summaryOf(start.state)).toBeNull();
  expect(summaryOf(new Simulation(1).state)).toBeNull();
  const { state } = editState(start, ({ journey }) => {
    if (!journey) return;
    journey.place = 1;
    journey.system = systemAround(5, 'cinder', 1);
    journey.left = {
      planet: 1,
      ticks: 75 * 60 * 20 + 5,
      extracted: { iron_ore: 9000, coal: 1500 },
      delivered: { cog: 1 },
      cargo: { steel: 300, relay: 40 },
    };
  });
  const summary = summaryOf(state);
  expect(summary).toMatchObject({ left: 'Cinder', here: 'Barrow' });
  if (!summary) return;
  expect(summaryLines(summary).map(([, value]) => value)).toEqual([
    '10,500 items',
    '1 item',
    '75 min',
    '340 items and the starter kit',
  ]);
  expect(summaryLines({ ...summary, cargo: 0 }).at(-1)?.[1]).toBe('The starter kit');
});

test('an unreadable save is only said to be kept if it was', () => {
  const notice = { kind: 'fell_back', problem: 'damaged', opened: null } as const;
  expect(describeNotice(notice)).toContain('The unreadable save was kept.');
  expect(describeNotice({ ...notice, isLost: true })).toContain(
    'The unreadable save could not be kept.',
  );
});
