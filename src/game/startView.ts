import { ENGINE_STAGES } from '../data/engine';
import { RECIPES } from '../data/recipes';
import { DEPOSIT_RESOURCES, type DepositResource } from '../data/resources';
import { TILE_SIZE } from '../shared/grid';
import type { WorldMap } from '../world/generateWorld';
import type { View } from './camera';

/** The ore that the Engine's first stage is made from. */
function firstOre(): DepositResource {
  const demand = ENGINE_STAGES[0]?.demand ?? {};
  const ore = DEPOSIT_RESOURCES.find((resource) =>
    Object.values(RECIPES).some(
      ({ inputs, output }) => inputs[resource] !== undefined && demand[output.item] !== undefined,
    ),
  );
  if (!ore) throw new Error('No recipe turns a deposit into what the first Engine stage needs');
  return ore;
}

/** Halfway between the Engine and the ore it needs first, so a new player sees both. */
export function startView(world: WorldMap): View {
  const deposit = world.startDeposits[firstOre()];
  const middle = world.size / 2;
  return {
    x: ((middle + deposit.x) / 2) * TILE_SIZE,
    y: ((middle + deposit.y) / 2) * TILE_SIZE,
    zoom: 0.5,
  };
}
