import { z } from 'zod';
import { ITEM_IDS } from '../shared/items';
import { RECIPES } from './recipes';
import { DEPOSIT_RESOURCES, type DepositResource } from './resources';

const stageSchema = z.strictObject({
  name: z.string().min(1),
  demand: z.partialRecord(z.enum(ITEM_IDS), z.number().int().positive()),
});

export type EngineStage = z.infer<typeof stageSchema>;

/** Canonical values: docs/GAME_DESIGN.md. */
export const ENGINE_STAGES: readonly EngineStage[] = z
  .array(stageSchema)
  .min(1)
  .parse([
    { name: 'Ignition', demand: { iron_plate: 100 } },
    { name: 'First Hunger', demand: { iron_plate: 300, copper_plate: 200 } },
    { name: 'The Mechanism', demand: { cog: 150, relay: 150 } },
    { name: 'Iron Will', demand: { steel: 300 } },
  ]);

/** The ore that the first stage is made from. */
export function firstOre(): DepositResource {
  const demand = ENGINE_STAGES[0]?.demand ?? {};
  const ore = DEPOSIT_RESOURCES.find((resource) =>
    Object.values(RECIPES).some(
      ({ inputs, output }) => inputs[resource] !== undefined && demand[output.item] !== undefined,
    ),
  );
  if (!ore) throw new Error('No recipe turns a deposit into what the first Engine stage needs');
  return ore;
}
