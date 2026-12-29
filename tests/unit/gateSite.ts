import { PARTS_PER_TILE } from '../../src/data/corruption';
import { engineReach } from '../../src/data/journey';
import type { Placement } from '../../src/shared/building';
import { Simulation } from '../../src/simulation/simulation';
import type { GateState } from '../../src/simulation/state';
import { build, editState, PLENTY, run, type EditableState } from './factory';

export const CENTRE = 128;
export const REACH = engineReach(6);

/** A journey after stage 6, with the ground corrupted as far as it will be. */
export function corrupted(seed = 5, reach = REACH, stock = PLENTY): Simulation {
  return editState(new Simulation({ seed, map: 'round', rules: 'journey' }), (state) => {
    for (const b of state.planets.home.buildings) {
      if (b.type === 'engine') b.stage = 6;
      if (b.type === 'core') b.stock = { ...stock };
    }
    state.planets.home.corruption = [
      { x: 2 * CENTRE, y: 2 * CENTRE, reach: reach * PARTS_PER_TILE },
    ];
  });
}

export const gateAt = (x: number, y: number): Placement => ({ type: 'gate', x, y, rotation: 0 });
export const place = (simulation: Simulation, ...placements: Placement[]) =>
  run(simulation, { type: 'place_buildings', placements });

/** Where a Gate can stand with so much free ground on every side. */
export function siteFor(simulation: Simulation, room = 0): { x: number; y: number } | null {
  const far = Math.ceil(REACH);
  for (let y = CENTRE - far; y <= CENTRE + far; y++)
    for (let x = CENTRE - far; x <= CENTRE + far; x++) {
      if (!simulation.checkPlacements([gateAt(x, y)]).ok) continue;
      const around = Array.from({ length: (6 + 2 * room) ** 2 }, (_, i) => ({
        type: 'conveyor' as const,
        x: x - room + (i % (6 + 2 * room)),
        y: y - room + Math.floor(i / (6 + 2 * room)),
        rotation: 0 as const,
      }));
      const check = simulation.checkPlacements(around);
      if (room === 0 || check.ok || check.reason === 'cannot_afford') return { x, y };
    }
  return null;
}

export function withGate(simulation = corrupted()) {
  const site = siteFor(simulation, 2);
  if (!site) throw new Error('No room for a Gate');
  build(simulation, gateAt(site.x, site.y));
  return { simulation, site };
}

export function gateOf(simulation: { state: Simulation['state'] }): GateState {
  const gate = simulation.state.planets.home.buildings.find(({ type }) => type === 'gate');
  if (gate?.type !== 'gate') throw new Error('No Gate');
  return gate as GateState;
}

export const editGate = (
  simulation: Simulation,
  edit: (gate: GateState, state: EditableState) => void,
) =>
  editState(simulation, (state) => {
    edit(gateOf({ state } as unknown as Simulation), state);
  });

/** The four tiles beside a Gate, with the way into it: from the north, east, south and west. */
export const beside = ({ x, y }: { x: number; y: number }) =>
  [
    { x: x + 2, y: y - 1, rotation: 1 },
    { x: x + 6, y: y + 3, rotation: 2 },
    { x: x + 4, y: y + 6, rotation: 3 },
    { x: x - 1, y: y + 1, rotation: 0 },
  ] as const;
