import { describe, expect, test } from 'vitest';
import { ENGINE_STAGES } from '../../src/data/engine';
import { machineLevel } from '../../src/game/soundMix';
import { LOOPS, SHOTS, SAMPLE_RATE, synthesize } from '../../src/game/synth';

const loudness = (samples: Float32Array) =>
  Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);

test('the Engine has a voice for every stage', () => {
  for (let stage = 0; stage <= ENGINE_STAGES.length; stage++)
    expect(LOOPS).toContain(`engine-${stage}`);
});

describe.each([...LOOPS, ...SHOTS])('the sound %s', (name) => {
  const samples = synthesize(name);

  test('can be heard and does not clip', () => {
    const peak = samples.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
    expect(peak).toBeLessThanOrEqual(1);
    expect(peak).toBeGreaterThan(0.5);
    expect(loudness(samples)).toBeGreaterThan(0.03);
  });

  test('is the same every time', () => {
    expect(synthesize(name)).toEqual(samples);
  });
});

test.each(LOOPS)('the loop %s has no click where it starts again', (name) => {
  const samples = synthesize(name);
  const step = (i: number) => Math.abs((samples[i] ?? 0) - (samples.at(i - 1) ?? 0));
  const largest = samples.reduce((most, _, i) => (i === 0 ? most : Math.max(most, step(i))), 0);
  expect(step(0)).toBeLessThanOrEqual(largest);
  // As loud at the seam as elsewhere.
  const part = SAMPLE_RATE / 20;
  const seam = [...samples.subarray(-part), ...samples.subarray(0, part)];
  expect(loudness(Float32Array.from(seam))).toBeLessThan(loudness(samples) * 4);
});

test.each(SHOTS)('%s fades out', (name) => {
  expect(loudness(synthesize(name).subarray(-200))).toBeLessThan(0.01);
});

describe('how loud machines are', () => {
  test('nothing without machines, and more with more of them, up to a limit', () => {
    expect(machineLevel(0, 1)).toBe(0);
    expect(machineLevel(1, 1)).toBeGreaterThan(0);
    expect(machineLevel(5, 1)).toBeGreaterThan(machineLevel(1, 1));
    expect(machineLevel(500, 1)).toBeLessThanOrEqual(1);
  });

  test('quieter from far away', () => {
    expect(machineLevel(3, 0.25)).toBeLessThan(machineLevel(3, 1));
  });
});
