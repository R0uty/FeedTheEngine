import { describe, expect, test } from 'vitest';
import { loadSettings, storeSettings } from '../../src/app/settingsStorage';
import { glowsOf, smokeOf, sparksOf } from '../../src/game/effects';
import { DEFAULT_SETTINGS, type Settings } from '../../src/shared/settings';

function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}
const blocked = () => {
  throw new Error('SecurityError');
};

describe('settings', () => {
  test('are kept', () => {
    const place = storage();
    const settings: Settings = {
      interfaceSize: 130,
      cameraSpeed: 150,
      calmEffects: true,
      raised: false,
      guide: false,
      smith: false,
    };
    storeSettings(() => place, settings);
    expect(loadSettings(() => place)).toEqual(settings);
  });

  test.each(['', 'null', '[]', '7', '{', '{"interfaceSize":9000,"cameraSpeed":"fast","guide":1}'])(
    'ignore what cannot be used: %s',
    (text) => {
      expect(loadSettings(() => storage({ settings: text }))).toEqual(DEFAULT_SETTINGS);
    },
  );

  test('one that cannot be used does not spoil the others', () => {
    const text = '{"interfaceSize":115,"cameraSpeed":-3,"guide":false}';
    expect(loadSettings(() => storage({ settings: text }))).toEqual({
      ...DEFAULT_SETTINGS,
      interfaceSize: 115,
      guide: false,
    });
  });

  test('work without storage', () => {
    expect(loadSettings(blocked)).toEqual(DEFAULT_SETTINGS);
    expect(() => storeSettings(blocked, DEFAULT_SETTINGS)).not.toThrow();
  });
});

describe('calm effects', () => {
  const total = (alphas: { alpha: number }[]) => alphas.reduce((sum, { alpha }) => sum + alpha, 0);

  test('have less smoke and no sparks', () => {
    expect(total(smokeOf('furnace', 5, 100, 1, true))).toBeLessThan(
      total(smokeOf('furnace', 5, 100, 1, false)) * 0.6,
    );
    expect(smokeOf('furnace', 5, 100, 1, true).length).toBeGreaterThan(0);
    expect(sparksOf('arc_furnace', 5, 100, 1, true)).toEqual([]);
    expect(sparksOf('arc_furnace', 5, 100, 1, false).length).toBeGreaterThan(0);
  });

  test('keep the light, but it does not flicker', () => {
    const lights = [0, 1, 2, 3].map((time) => glowsOf('furnace', 5, time, 1, true)[0]?.strength);
    expect(new Set(lights).size).toBe(1);
    expect(lights[0]).toBeGreaterThan(0.3);
  });
});
