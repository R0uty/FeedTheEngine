import type { Rotation } from '../shared/building';
import { Simulation, type SimulationState } from '../simulation/simulation';
import { firstSight } from '../world/sight';
import { groundIn, makeSystem } from '../world/system';
import type { BuildingState, MachineState, State } from '../simulation/state';

// The factory of the performance targets in docs/ARCHITECTURE.md: 1,000 machines at work and 10,000
// items on the move. It is written straight into the state, so it stands on no deposits.

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

const ENDLESS = 1_000_000;
/** An ordinary planet of ash, with the Engine as far from the west as on the flat map. */
const ON_BELT = { system: 4, planet: 3, at: { x: 128, y: 96 } };
/** The belt has fewer rows. So all moves north, but for the Extractors: half of them stand in the east. */
const NORTH = 32;

/** Around the Engine it looks the same on both maps. */
export function benchmarkFactory(onBelt = false): SimulationState {
  const { system, planet, at } = ON_BELT;
  const game = new Simulation(onBelt ? groundIn(makeSystem(system), planet, at) : 1);
  const north = onBelt ? NORTH : 0;
  const state = structuredClone(game.state) as State;
  const add = (building: WithoutId<BuildingState>) =>
    state.planets.home.buildings.push({ id: state.nextId++, ...building } as BuildingState);

  const machine = (
    type: MachineState['type'],
    x: number,
    y: number,
    recipeId: string,
    input: MachineState['input'] = {},
  ) =>
    add({
      type,
      x,
      y,
      rotation: 0,
      enabled: true,
      recipeId,
      crafting: false,
      progress: 0,
      input,
      output: {},
    });
  const belt = (x: number, y: number, rotation: Rotation = 0, items = 0) =>
    add({
      type: 'conveyor',
      x,
      y,
      rotation,
      items: [192, 128, 64, 0]
        .slice(4 - items)
        .map((pos) => ({ item: 'iron_plate', pos, from: 0 })),
      nextInput: 0,
    });
  const storage = (x: number, y: number) => add({ type: 'storage', x, y, rotation: 0, items: [] });

  // 400 extractors, each feeding a furnace that feeds a storage.
  for (let i = 0; i < 400; i++) {
    const isEast = onBelt && i >= 200;
    const [x, y] = isEast
      ? [226 + ((i - 200) % 14) * 11, 2 + Math.floor((i - 200) / 14) * 3]
      : [2 + (i % 20) * 11, 2 + Math.floor(i / 20) * 3];
    machine('extractor', x, y, 'extract_iron_ore');
    belt(x + 2, y);
    belt(x + 3, y);
    machine('furnace', x + 4, y, 'smelt_iron_plate');
    belt(x + 6, y);
    belt(x + 7, y);
    storage(x + 8, y);
  }
  // 200 assemblers with generators to match.
  for (let i = 0; i < 200; i++) {
    const [x, y] = [2 + (i % 34) * 6, 64 - north + Math.floor(i / 34) * 4];
    machine('assembler', x, y, 'assemble_cog', { iron_plate: ENDLESS });
    add({ type: 'power_pole', x: x + 3, y, rotation: 0 });
    belt(x + 3, y + 1);
    storage(x + 4, y + 1);
  }
  for (let i = 0; i < 34; i++) {
    add({ type: 'power_pole', x: 5 + i * 6, y: 88 - north, rotation: 0 });
    add({
      type: 'generator',
      x: 4 + i * 6,
      y: 89 - north,
      rotation: 0,
      fuel: { coal: ENDLESS },
      energy: 0,
    });
  }
  // 52 rings of 56 conveyors. With gaps between the items, everything keeps moving.
  for (let i = 0; i < 52; i++) {
    const [x, y] = [2 + (i % 4) * 29, 93 - north + Math.floor(i / 4) * 3];
    let n = 0;
    const next = () => (n++ % 7 < 3 ? 4 : 3);
    for (let dx = 0; dx < 27; dx++) belt(x + dx, y, 0, next());
    belt(x + 27, y, 1, next());
    for (let dx = 27; dx > 0; dx--) belt(x + dx, y + 1, 2, next());
    belt(x, y + 1, 3, next());
  }
  const { home } = state.planets;
  home.seen = firstSight(home.buildings, game.world);
  return state;
}
