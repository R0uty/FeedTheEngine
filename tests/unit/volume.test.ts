import { describe, expect, test } from 'vitest';
import { loadVolume, storeVolume } from '../../src/app/volumeStorage';
import { DEFAULT_VOLUME } from '../../src/shared/volume';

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

describe('volume', () => {
  test('is kept', () => {
    const place = storage();
    const volume = { all: 0.5, effects: 0, ambience: 1 };
    storeVolume(() => place, volume);
    expect(loadVolume(() => place)).toEqual(volume);
  });

  test('has defaults when nothing is stored', () => {
    expect(loadVolume(() => storage())).toEqual(DEFAULT_VOLUME);
  });

  test.each(['', 'null', '[]', '{"all":7,"effects":0,"ambience":0}', '{"all":"1"}', '{'])(
    'ignores what it cannot use: %s',
    (text) => {
      expect(loadVolume(() => storage({ volume: text }))).toEqual(DEFAULT_VOLUME);
    },
  );

  test('works without storage', () => {
    expect(loadVolume(blocked)).toEqual(DEFAULT_VOLUME);
    expect(() => storeVolume(blocked, DEFAULT_VOLUME)).not.toThrow();
  });
});
