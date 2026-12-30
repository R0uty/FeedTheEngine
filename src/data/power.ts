import type { MachineType, PowerKind } from '../shared/building';
import { BUILDINGS, LAB } from './buildings';
import { RECIPES, recipesOf } from './recipes';

export interface PowerNeed {
  readonly kind: PowerKind;
  readonly kW: number;
}

/** What draws power only while it works. */
type Worker =
  | { readonly type: MachineType; readonly recipeId: string | null }
  | { readonly type: 'research_lab' };

/** What a machine draws while it works on a recipe, or a Lab on records. */
export function powerNeed(worker: Worker): PowerNeed {
  if (worker.type === 'research_lab') return { kind: 'normal', kW: LAB.powerKW };
  const { type, recipeId } = worker;
  const ofRecipe = recipeId === null ? undefined : RECIPES[recipeId]?.power;
  return ofRecipe ?? { kind: 'normal', kW: BUILDINGS[type].machine?.powerKW ?? 0 };
}

/** Whether a kind of machine draws a kind of power with any recipe. */
export const mayNeed = (type: Worker['type'], kind: PowerKind): boolean =>
  type === 'research_lab'
    ? powerNeed({ type }).kind === kind
    : recipesOf(type).some(([recipeId]) => {
        const need = powerNeed({ type, recipeId });
        return need.kind === kind && need.kW > 0;
      });
