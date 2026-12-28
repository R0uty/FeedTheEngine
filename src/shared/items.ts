export const ITEM_IDS = ['iron_ore', 'copper_ore', 'coal', 'stone', 'iron_plate'] as const;
export type ItemId = (typeof ITEM_IDS)[number];

/** Numbers of items by kind. A missing kind means none. */
export type ItemCounts = Partial<Record<ItemId, number>>;
