import { describe, expect, test } from 'vitest';
import { landingShare } from '../../src/data/landing';
import { PLANET_KINDS } from '../../src/shared/planet';
import { makePlanet } from '../../src/world/belt';
import { choosePlace, judge, LANDING_SAMPLE } from '../../src/world/landing';
import { makeSystem } from '../../src/world/system';

/** Of 300 systems in all, a quarter in each file, so that vitest runs them side by side. */
const SYSTEMS = 75;

export function checksSystems(quarter: 0 | 1 | 2 | 3): void {
  const systems = Array.from({ length: SYSTEMS }, (_, i) => makeSystem(1 + quarter * SYSTEMS + i));
  const rooms = { open: 0, some_lava: 0, tight: 0 };

  const name = `systems ${1 + quarter * SYSTEMS} to ${(quarter + 1) * SYSTEMS}`;
  describe(name, { timeout: 60_000 }, () => {
    test.each(PLANET_KINDS)('every %s planet offers enough places, and a good one', (kind) => {
      for (const { number, planets } of systems) {
        const seed = planets.find((planet) => planet.kind === kind)?.seed ?? 0;
        const planet = makePlanet(seed, kind);
        const system = `system ${number}`;
        let allowed = 0;
        for (const at of LANDING_SAMPLE.places) {
          const verdict = judge(planet, at);
          if (!verdict.ok) continue;
          allowed++;
          rooms[verdict.room]++;
        }
        expect(allowed / LANDING_SAMPLE.ofBelt, system).toBeGreaterThanOrEqual(landingShare(kind));
        const chosen = judge(planet, choosePlace(planet));
        expect(chosen.ok, system).toBe(true);
        if (chosen.ok) expect([chosen.crystal, chosen.graves], system).not.toContain('very_far');
      }
    });

    test('every word for the room tells something', () => {
      const all = rooms.open + rooms.some_lava + rooms.tight;
      expect(all).toBeGreaterThan(0);
      for (const [word, count] of Object.entries(rooms))
        expect(count / all, word).toBeGreaterThanOrEqual(0.05);
    });
  });
}
