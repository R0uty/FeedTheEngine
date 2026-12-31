import { describe, expect, test } from 'vitest';
import type { GuideStep } from '../../src/shared/guide';
import type { ItemId } from '../../src/shared/items';
import { Simulation } from '../../src/simulation/simulation';
import { guideText } from '../../src/ui/guideText';
import { explorer } from './explorer';
import { ALL_SEEN, editState, run } from './factory';

const onPlanet = (seed: number) => new Simulation({ seed, map: 'round' });
const search = (simulation: Simulation, item: ItemId) => {
  const finding = simulation.planet('home')?.search(item, 'deep_extractor');
  if (!finding) throw new Error('No home');
  return finding;
};

describe('looking for what was not found yet', () => {
  // All kinds of ground and ore.
  test.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])(
    'following the direction again and again leads to all of it on planet %i',
    (seed) => {
      const simulation = editState(onPlanet(seed), (state) => {
        for (const building of state.planets.home.buildings)
          if (building.type === 'core') building.stock = { iron_plate: 1000 };
      });
      for (const item of ['crystal', 'soul_essence'] as const) {
        let steps = 0;
        for (let next = search(simulation, item); next.kind !== 'here'; steps++) {
          if (next.kind === 'none' || steps > 60) throw new Error(`${item}: ${next.kind}`);
          const planet = simulation.planet('home');
          if (!planet) throw new Error('No home');
          const placements = [explorer(planet, next.from.at, next.direction)];
          expect(run(simulation, { type: 'place_buildings', placements })).toEqual({ ok: true });
          next = search(simulation, item);
        }
      }
    },
  );

  test('it is found once a place for the machine is in sight, and never before', () => {
    expect(search(onPlanet(4), 'crystal')).toMatchObject({ kind: 'hidden', glimpsed: false });
    const seen = editState(onPlanet(4), (state) => {
      state.planets.home.seen = ALL_SEEN;
    });
    expect(search(seen, 'crystal').kind).toBe('here');
    // One corner of it is not enough.
    const [site] = seen.world.distantDeposits.crystal;
    if (!site) throw new Error('No Crystal');
    let edge = site.x;
    while (seen.world.depositAt(edge - 1, site.y) === 'crystal') edge--;
    const glimpse = editState(onPlanet(4), ({ planets: { home } }) => {
      const row = home.seen[site.y] ?? '';
      const digit = Math.floor(edge / 4);
      home.seen[site.y] =
        `${row.slice(0, digit)}${(8 >> (edge % 4)).toString(16)}${row.slice(digit + 1)}`;
    });
    expect(glimpse.planet('home')?.isSeen(edge, site.y)).toBe(true);
    expect(search(glimpse, 'crystal')).toMatchObject({ kind: 'hidden', glimpsed: true });
  });

  test('the text gives a direction and no distance', () => {
    const { progress } = onPlanet(4);
    const step: GuideStep = {
      kind: 'explore',
      item: 'crystal',
      building: 'deep_extractor',
      from: { type: 'power_pole', at: { x: 150, y: 99 }, distance: 38, direction: 'north-east' },
      isFar: true,
      direction: 'north-east',
      glimpsed: false,
    };
    expect(guideText(step, progress)).toBe(
      'No Crystal has been found yet. The way to some leads far north-east from the Power Pole that stands 38 tiles north-east of the Engine. Build along it to uncover the ground.',
    );
    expect(guideText({ ...step, on: 'frozen' }, progress, 'frozen')).toContain(
      'that stands 38 tiles north-east of the Core.',
    );
    const engine = {
      type: 'engine',
      at: { x: 124, y: 124 },
      distance: 0,
      direction: 'east',
    } as const;
    expect(guideText({ ...step, item: 'soul_essence', isFar: false, from: engine }, progress)).toBe(
      'No Mass Grave has been found yet. The way to one leads north-east from the Engine. Build along it to uncover the ground.',
    );
    const cutOff: GuideStep = { ...step, isFar: false, cutOff: true, from: engine };
    expect(guideText(cutOff, progress)).toMatch(/^The Crystal in sight lies beyond lava, where/);
    expect(guideText(cutOff, progress, 'home', 'green')).toMatch(
      /^The Crystal in sight lies beyond water, where/,
    );
    expect(guideText({ ...step, isFar: false, glimpsed: true, from: engine }, progress)).toBe(
      'The Crystal in sight has no room for another Deep Extractor. The way to more leads north-east from the Engine. Build along it to uncover the ground.',
    );
  });
});
