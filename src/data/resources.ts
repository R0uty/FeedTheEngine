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
export const DEPOSIT_RESOURCES = [
  ...BASIC_DEPOSITS,
  'crystal',
  'soul_essence',
  'still_iron',
] as const satisfies ItemId[];
export type DepositResource = (typeof DEPOSIT_RESOURCES)[number];
/** Those that lie far from the Engine. */
export type DistantDeposit = Exclude<DepositResource, BasicDeposit>;

const itemSchema = z.strictObject({
  name: z.string().min(1),
  /** Energy released when burnt. Only fuels have it. */
  fuelKJ: z.number().int().positive().optional(),
  /** What the place is called where it lies in the ground, if not after the item. */
  deposit: z.string().min(1).optional(),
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
    soul_essence: { name: 'Soul Essence', deposit: 'Mass Grave' },
    refined_essence: { name: 'Refined Essence', fuelKJ: 14_400 },
    soulsteel: { name: 'Soulsteel' },
    fettered_core: { name: 'Fettered Core' },
    still_iron: { name: 'Still Iron' },
    awakened_iron: { name: 'Awakened Iron' },
    field_record: { name: 'Field Record' },
    deep_record: { name: 'Deep Record' },
    bound_record: { name: 'Bound Record' },
  });
