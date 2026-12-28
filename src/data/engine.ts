import { z } from 'zod';
import { ITEM_IDS } from '../shared/items';

const stageSchema = z.strictObject({
  name: z.string().min(1),
  demand: z.partialRecord(z.enum(ITEM_IDS), z.number().int().positive()),
});

export type EngineStage = z.infer<typeof stageSchema>;

/** Canonical values: docs/GAME_DESIGN.md. */
export const ENGINE_STAGES: readonly EngineStage[] = z
  .array(stageSchema)
  .min(1)
  .parse([{ name: 'Ignition', demand: { iron_plate: 100 } }]);
