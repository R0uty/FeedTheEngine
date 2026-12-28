import { z } from 'zod';
import { ITEM_IDS, type ItemId } from '../shared/items';

/** Resources found as deposits in the ground. */
export const DEPOSIT_RESOURCES = [
  'iron_ore',
  'copper_ore',
  'coal',
  'stone',
] as const satisfies ItemId[];
export type DepositResource = (typeof DEPOSIT_RESOURCES)[number];

const itemSchema = z.strictObject({ name: z.string().min(1) });

export const ITEMS: Readonly<Record<ItemId, z.infer<typeof itemSchema>>> = z
  .record(z.enum(ITEM_IDS), itemSchema)
  .parse({
    iron_ore: { name: 'Iron Ore' },
    copper_ore: { name: 'Copper Ore' },
    coal: { name: 'Coal' },
    stone: { name: 'Stone' },
    iron_plate: { name: 'Iron Plate' },
  });
