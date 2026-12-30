import { expect, test } from 'vitest';
import { KINDS } from '../../src/data/kinds';
import type { PlanetKind } from '../../src/shared/planet';
import { groundIn, makeSystem } from '../../src/world/system';
import { obeyUntilPlace, obeyUntilStage } from './obedientPlayer';

/** In a system where that kind is the start, or the first choice after another planet. */
function systemWith(kind: PlanetKind, isStart: boolean) {
  const { number, planets } = makeSystem(48213);
  const own = planets.filter((planet) => planet.kind === kind);
  const others = planets.filter((planet) => planet.kind !== kind);
  const start = kind === 'ordinary' ? 'rich' : 'ordinary';
  const first = others.filter((planet) => planet.kind === start);
  const rest = others.filter((planet) => planet.kind !== start);
  const ordered = isStart ? [...own, ...others] : [...first, ...own, ...rest];
  return groundIn({ number, planets: ordered }, 0);
}

/** Whoever only follows the guide gets away from such a planet. */
export function leaves(kind: PlanetKind): void {
  test(`whoever obeys leaves a planet of the kind ${KINDS[kind].name}`, () => {
    const { player, minutes } = obeyUntilPlace(systemWith(kind, true), 1);
    expect(player.simulation.state.journey).toMatchObject({ place: 1 });
    expect(player.simulation.state.journey?.system.planets[0]).toMatchObject({
      kind,
      isGone: true,
    });
    // Within an evening.
    expect(minutes).toBeLessThan(300);
  }, 120_000);
}

/** All that there is to do on a second planet of the kind. */
export function finishes(kind: PlanetKind): void {
  test(`whoever obeys completes stage 12 on a second planet of the kind ${KINDS[kind].name}`, () => {
    const { player } = obeyUntilStage(systemWith(kind, false), 12);
    expect(player.simulation.world.kind).toBe(kind);
    expect(player.simulation.state.journey).toMatchObject({ place: 1, planet: 1 });
  }, 300_000);
}
