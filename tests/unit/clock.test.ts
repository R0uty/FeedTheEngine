import { describe, expect, test } from 'vitest';
import { Clock } from '../../src/app/clock';

function ticksOverOneSecond(framesPerSecond: number): number {
  const clock = new Clock();
  let ticks = 0;
  // The extra millisecond keeps floating-point rounding from hiding the last tick.
  for (let i = 0; i < framesPerSecond; i++) ticks += clock.advance(1000 / framesPerSecond);
  return ticks + clock.advance(1);
}

describe('Clock', () => {
  test.each([10, 30, 60, 144])('gives 20 ticks per second at %i FPS', (fps) => {
    expect(ticksOverOneSecond(fps)).toBe(20);
  });

  test('keeps the remainder between frames', () => {
    const clock = new Clock();
    expect([clock.advance(30), clock.advance(30), clock.advance(40)]).toEqual([0, 1, 1]);
  });

  test('gives at most 10 ticks per frame and drops the rest', () => {
    const clock = new Clock();
    expect(clock.advance(60_000)).toBe(10);
    expect(clock.advance(0)).toBe(0);
  });

  test('gives no ticks while paused and does not catch up afterwards', () => {
    const clock = new Clock();
    clock.paused = true;
    expect(clock.advance(400)).toBe(0);
    clock.paused = false;
    expect(clock.advance(50)).toBe(1);
  });

  test.each([
    [2, 40],
    [4, 80],
  ] as const)('at %dx gives %i ticks per second', (speed, expected) => {
    const clock = new Clock();
    clock.speed = speed;
    let ticks = 0;
    for (let i = 0; i < 60; i++) ticks += clock.advance(1000 / 60);
    expect(ticks + clock.advance(1)).toBe(expected);
  });

  test('knows how far it is towards the next tick', () => {
    const clock = new Clock();
    clock.advance(70);
    expect(clock.fraction).toBeCloseTo(0.4);
  });
});
