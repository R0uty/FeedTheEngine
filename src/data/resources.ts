import { z } from 'zod';
import { ITEM_IDS, type ItemId } from '../shared/items';

/** Resources of which a deposit lies near the Engine. */
export const BASIC_DEPOSITS = [
  'iron_ore',
  'copper_ore',
  'coal',
  'stone',
] as const satisfies ItemId[];
export type BasicDeposit = (typeof BASIC_DEPOSITS)[number];

/** All resources found as deposits in the ground. New ones go last: maps are made from the order. */
export const DEPOSIT_RESOURCES = [...BASIC_DEPOSITS, 'crystal'] as const satisfies ItemId[];
export type DepositResource = (typeof DEPOSIT_RESOURCES)[number];

const itemSchema = z.strictObject({
  name: z.string().min(1),
  /** Energy released when burnt. Only fuels have it. */
  fuelKJ: z.number().int().positive().optional(),
});

export const ITEMS: Readonly<Record<ItemId, z.infer<typeof itemSchema>>> = z
  .record(z.enum(ITEM_IDS), itemSchema)
  .parse({
    iron_ore: { name: 'Iron Ore' },
    copper_ore: { name: 'Copper Ore' },
    coal: { name: 'Coal', fuelKJ: 3600 },
    stone: { name: 'Stone' },
    iron_plate: { name: 'Iron Plate' },
    copper_plate: { name: 'Copper Plate' },
    cog: { name: 'Cog' },
    relay: { name: 'Relay' },
    steel: { name: 'Steel' },
    crystal: { name: 'Crystal' },
    resonator: { name: 'Resonator' },
  });
