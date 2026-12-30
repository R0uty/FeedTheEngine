import { expect, it } from 'vitest';
import type { FarewellPicture } from '../../src/game/farewell';
import { engineLevel } from '../../src/game/look';
import type { LoopLevels } from '../../src/game/sound';
import type { LoopName } from '../../src/game/synth';
import type { WorldSource } from '../../src/game/worldSource';
import { NOTHING_HEARD, WorldSound } from '../../src/game/worldSound';

const engineProgress = { stage: 3, from: 0, until: 6 };
const ENGINE = `engine-${engineLevel(engineProgress)}` as LoopName;

function listen(id = 'home') {
  const played: string[] = [];
  let loops: LoopLevels = {};
  const sound = new WorldSound({
    source: { id, engineProgress } as unknown as WorldSource,
    sound: { play: (name) => played.push(name), setLoops: (levels) => (loops = levels) },
  });
  return { sound, played, loops: () => loops };
}

it('hums louder with more machines, and quieter from further away', () => {
  const { sound, loops } = listen();
  const hum = (count: number, zoom: number) => {
    sound.hum(true, { machines: new Map([['fire', count]]), engine: true }, zoom);
    return loops();
  };
  const near = hum(2, 1);
  expect(Object.keys(near).sort()).toEqual([ENGINE, 'fire', 'wind']);
  expect(hum(8, 1).fire).toBeGreaterThan(near.fire ?? 1);
  const far = hum(2, 0.25);
  expect(far.fire).toBeLessThan(near.fire ?? 0);
  expect(far[ENGINE]).toBeLessThan(near[ENGINE] ?? 0);
  expect(far.wind).toBe(near.wind);
});

it('is silent in a pause', () => {
  const { sound, loops } = listen();
  sound.hum(true, NOTHING_HEARD, 1);
  expect(loops()).not.toEqual({});
  sound.hum(false, { machines: new Map([['fire', 2]]), engine: true }, 1);
  expect(loops()).toEqual({});
});

it('lets the Engine be felt out of view, but not from another planet', () => {
  for (const [id, isFelt] of [
    ['home', true],
    ['frozen', false],
  ] as const) {
    const { sound, loops } = listen(id);
    sound.hum(true, NOTHING_HEARD, 1);
    expect((loops()[ENGINE] ?? 0) > 0).toBe(isFelt);
  }
});

it('gets louder until the planet breaks, sounds once then, and falls silent', () => {
  const { sound, played, loops } = listen();
  const at = (crack: number) => {
    sound.farewell({ crack } as FarewellPicture);
    return loops();
  };
  const first = at(0)[ENGINE] ?? 0;
  expect(first).toBeGreaterThan(0);
  expect(at(0.5)[ENGINE]).toBeGreaterThan(first);
  expect(played).toEqual([]);
  expect(at(0.6)).toEqual({});
  expect(at(0.8)).toEqual({});
  expect(played).toEqual(['rupture']);
});
