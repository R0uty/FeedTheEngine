import type { MachineType, PowerKind } from '../shared/building';
import { BUILDINGS } from './buildings';
import { RECIPES, recipesOf } from './recipes';

export interface PowerNeed {
  readonly kind: PowerKind;
  readonly kW: number;
}

/** What a machine draws while it works on a recipe. */
export function powerNeed({
  type,
  recipeId,
}: {
  readonly type: MachineType;
  readonly recipeId: string | null;
}): PowerNeed {
  const ofRecipe = recipeId === null ? undefined : RECIPES[recipeId]?.power;
  return ofRecipe ?? { kind: 'normal', kW: BUILDINGS[type].machine?.powerKW ?? 0 };
}

/** Whether a kind of machine draws a kind of power with any recipe. */
export const mayNeed = (type: MachineType, kind: PowerKind): boolean =>
  recipesOf(type).some(([recipeId]) => {
    const need = powerNeed({ type, recipeId });
    return need.kind === kind && need.kW > 0;
  });
