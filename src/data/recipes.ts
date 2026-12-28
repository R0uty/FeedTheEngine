import { z } from 'zod';
import { ITEM_IDS, type ItemId } from '../shared/items';
import type { DepositResource } from './resources';

const count = z.number().int().positive();

const recipeSchema = z.strictObject({
  name: z.string().min(1),
  machine: z.enum(['extractor', 'furnace']),
  /** Duration at full speed. 20 ticks are one second. */
  ticks: count,
  /** Empty for extraction. */
  inputs: z.partialRecord(z.enum(ITEM_IDS), count),
  output: z.strictObject({ item: z.enum(ITEM_IDS), count }),
});

export type Recipe = z.infer<typeof recipeSchema>;

/** Canonical values: docs/GAME_DESIGN.md. */
export const RECIPES: Readonly<Record<string, Recipe>> = z.record(z.string(), recipeSchema).parse({
  extract_iron_ore: {
    name: 'Extract Iron Ore',
    machine: 'extractor',
    ticks: 40,
    inputs: {},
    output: { item: 'iron_ore', count: 1 },
  },
  smelt_iron_plate: {
    name: 'Smelt Iron Plate',
    machine: 'furnace',
    ticks: 40,
    inputs: { iron_ore: 1 },
    output: { item: 'iron_plate', count: 1 },
  },
});

const entries = Object.entries(RECIPES);

export function extractionRecipe(deposit: DepositResource): string | null {
  const found = entries.find(
    ([, recipe]) => recipe.machine === 'extractor' && recipe.output.item === deposit,
  );
  return found?.[0] ?? null;
}

/** The first recipe of a machine that uses an item. */
export function recipeUsing(machine: Recipe['machine'], item: ItemId): string | null {
  const found = entries.find(
    ([, recipe]) => recipe.machine === machine && recipe.inputs[item] !== undefined,
  );
  return found?.[0] ?? null;
}
