import { describe, expect, test } from 'vitest';
import { beltFields } from '../../src/data/kinds';
import { landingShare } from '../../src/data/landing';
import { PLANET_KINDS, type PlanetKind } from '../../src/shared/planet';
import { makePlanet } from '../../src/world/belt';
import { choosePlace, judge, LANDING_SAMPLE } from '../../src/world/landing';
import { makeSystem } from '../../src/world/system';

/** Of 300 systems in all, a quarter in each file, so that vitest runs them side by side. */
const SYSTEMS = 75;

export function checksSystems(quarter: 0 | 1 | 2 | 3): void {
  const systems = Array.from({ length: SYSTEMS }, (_, i) => makeSystem(1 + quarter * SYSTEMS + i));
  const planetIn = ({ number, planets }: (typeof systems)[number], kind: PlanetKind) => {
    const found = planets.find((planet) => planet.kind === kind);
    if (!found) throw new Error(`No ${kind} planet in system ${number}`);
    return makePlanet(found.seed, kind);
  };

  const name = `systems ${1 + quarter * SYSTEMS} to ${(quarter + 1) * SYSTEMS}`;
  describe(name, { timeout: 60_000 }, () => {
    test.each(PLANET_KINDS)(
      'every %s planet holds its fields and offers enough places, and a good one',
      (kind) => {
        for (const each of systems) {
          const planet = planetIn(each, kind);
          const system = `system ${each.number}`;
          for (const item of ['crystal', 'soul_essence'] as const)
            expect(
              planet.fields.filter((field) => field.item === item),
              `${item}, ${system}`,
            ).toHaveLength(beltFields(kind, item));
          const allowed = LANDING_SAMPLE.places.filter((at) => judge(planet, at).ok).length;
          expect(allowed / LANDING_SAMPLE.ofBelt, system).toBeGreaterThanOrEqual(
            landingShare(kind),
          );
          const chosen = judge(planet, choosePlace(planet));
          expect(chosen.ok, system).toBe(true);
          if (chosen.ok) expect([chosen.crystal, chosen.graves], system).not.toContain('very_far');
        }
      },
    );

    test('every word for the room tells something', () => {
      const rooms = { open: 0, some_lava: 0, tight: 0 };
      // Every third system is enough for shares.
      for (const each of systems.filter((_, i) => i % 3 === 0))
        for (const kind of PLANET_KINDS) {
          const planet = planetIn(each, kind);
          for (const at of LANDING_SAMPLE.places) {
            const verdict = judge(planet, at);
            if (verdict.ok) rooms[verdict.room]++;
          }
        }
      const all = rooms.open + rooms.some_lava + rooms.tight;
      expect(all).toBeGreaterThan(0);
      for (const [word, count] of Object.entries(rooms))
        expect(count / all, word).toBeGreaterThanOrEqual(0.05);
    });
  });
}
