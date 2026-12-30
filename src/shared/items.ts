export const ITEM_IDS = [
  'iron_ore',
  'copper_ore',
  'coal',
  'stone',
  'iron_plate',
  'copper_plate',
  'cog',
  'relay',
  'steel',
  'crystal',
  'resonator',
  'soul_essence',
  'refined_essence',
  'soulsteel',
  'fettered_core',
  'still_iron',
  'awakened_iron',
  'field_record',
  'deep_record',
  'bound_record',
] as const;
export type ItemId = (typeof ITEM_IDS)[number];

/** Numbers of items by kind. A missing kind means none. */
export type ItemCounts = Partial<Record<ItemId, number>>;

export function addItems(counts: ItemCounts, item: ItemId, amount: number): void {
  counts[item] = (counts[item] ?? 0) + amount;
}

/**
 * The kinds present and how many of each, always in the same order. Never use `Object.entries` for
 * this: key order depends on history and changes when a save is loaded.
 */
export function itemEntries(counts: Readonly<ItemCounts>): [ItemId, number][] {
  const entries: [ItemId, number][] = [];
  for (const item of ITEM_IDS) {
    const count = counts[item];
    if (count) entries.push([item, count]);
  }
  return entries;
}
