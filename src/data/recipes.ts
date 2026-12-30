import { z } from 'zod';
import { MACHINE_TYPES, POWER_KINDS } from '../shared/building';
import { ITEM_IDS, type ItemId } from '../shared/items';
import { RULE_SETS } from '../shared/journey';
import type { DepositResource } from './resources';

const count = z.number().int().positive();

const recipeSchema = z.strictObject({
  name: z.string().min(1),
  machine: z.enum(MACHINE_TYPES),
  /** Duration at full speed. 20 ticks are one second. */
  ticks: count,
  /** Empty for extraction. */
  inputs: z.partialRecord(z.enum(ITEM_IDS), count),
  output: z.strictObject({ item: z.enum(ITEM_IDS), count }),
  /** Drawn while crafting. Without it, the machine decides. */
  power: z.strictObject({ kind: z.enum(POWER_KINDS), kW: count }).optional(),
  /** The only rules under which it is offered. */
  rules: z.enum(RULE_SETS).optional(),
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
  extract_copper_ore: {
    name: 'Extract Copper Ore',
    machine: 'extractor',
    ticks: 40,
    inputs: {},
    output: { item: 'copper_ore', count: 1 },
  },
  extract_coal: {
    name: 'Extract Coal',
    machine: 'extractor',
    ticks: 40,
    inputs: {},
    output: { item: 'coal', count: 1 },
  },
  extract_stone: {
    name: 'Extract Stone',
    machine: 'extractor',
    ticks: 40,
    inputs: {},
    output: { item: 'stone', count: 1 },
  },
  smelt_iron_plate: {
    name: 'Smelt Iron Plate',
    machine: 'furnace',
    ticks: 40,
    inputs: { iron_ore: 1 },
    output: { item: 'iron_plate', count: 1 },
  },
  smelt_copper_plate: {
    name: 'Smelt Copper Plate',
    machine: 'furnace',
    ticks: 40,
    inputs: { copper_ore: 1 },
    output: { item: 'copper_plate', count: 1 },
  },
  assemble_cog: {
    name: 'Assemble Cog',
    machine: 'assembler',
    ticks: 40,
    inputs: { iron_plate: 2 },
    output: { item: 'cog', count: 1 },
  },
  assemble_relay: {
    name: 'Assemble Relay',
    machine: 'assembler',
    ticks: 40,
    inputs: { iron_plate: 1, copper_plate: 2 },
    output: { item: 'relay', count: 1 },
  },
  forge_steel: {
    name: 'Forge Steel',
    machine: 'arc_furnace',
    ticks: 80,
    inputs: { iron_plate: 3, coal: 1 },
    output: { item: 'steel', count: 1 },
  },
  extract_crystal: {
    name: 'Extract Crystal',
    machine: 'deep_extractor',
    ticks: 60,
    inputs: {},
    output: { item: 'crystal', count: 1 },
  },
  assemble_resonator: {
    name: 'Assemble Resonator',
    machine: 'assembler',
    ticks: 80,
    inputs: { crystal: 2, steel: 1 },
    output: { item: 'resonator', count: 1 },
  },
  cast_cogs: {
    name: 'Cast Cogs',
    machine: 'assembler',
    ticks: 80,
    inputs: { steel: 1 },
    output: { item: 'cog', count: 3 },
  },
  extract_soul_essence: {
    name: 'Extract Soul Essence',
    machine: 'deep_extractor',
    ticks: 60,
    inputs: {},
    output: { item: 'soul_essence', count: 1 },
  },
  refine_essence: {
    name: 'Refine Essence',
    machine: 'soul_forge',
    ticks: 80,
    inputs: { soul_essence: 2 },
    output: { item: 'refined_essence', count: 1 },
    power: { kind: 'normal', kW: 300 },
  },
  forge_soulsteel: {
    name: 'Forge Soulsteel',
    machine: 'soul_forge',
    ticks: 80,
    inputs: { refined_essence: 1, steel: 2 },
    output: { item: 'soulsteel', count: 1 },
    power: { kind: 'infernal', kW: 900 },
  },
  forge_fettered_core: {
    name: 'Forge Fettered Core',
    machine: 'soul_forge',
    ticks: 120,
    inputs: { soulsteel: 2, resonator: 1, refined_essence: 1 },
    output: { item: 'fettered_core', count: 1 },
    power: { kind: 'infernal', kW: 900 },
  },
  extract_still_iron: {
    name: 'Extract Still Iron',
    machine: 'deep_extractor',
    ticks: 60,
    inputs: {},
    output: { item: 'still_iron', count: 1 },
    rules: 'linked',
  },
  awaken_iron: {
    name: 'Awaken Iron',
    machine: 'soul_forge',
    ticks: 120,
    inputs: { still_iron: 2, fettered_core: 1 },
    output: { item: 'awakened_iron', count: 1 },
    power: { kind: 'infernal', kW: 900 },
    rules: 'linked',
  },
  write_field_record: {
    name: 'Write Field Record',
    machine: 'assembler',
    ticks: 100,
    inputs: { cog: 1, copper_plate: 1 },
    output: { item: 'field_record', count: 1 },
  },
  write_deep_records: {
    name: 'Write Deep Records',
    machine: 'assembler',
    ticks: 200,
    inputs: { resonator: 1, relay: 1 },
    output: { item: 'deep_record', count: 2 },
  },
  write_bound_records: {
    name: 'Write Bound Records',
    machine: 'assembler',
    ticks: 200,
    inputs: { soulsteel: 1, resonator: 1 },
    output: { item: 'bound_record', count: 2 },
  },
  // Whole mouthfuls, as a craft takes whole ticks: one at a time could not get 25% faster.
  devour_iron_ore: {
    name: 'Devour Iron Ore',
    machine: 'maw',
    ticks: 40,
    inputs: {},
    output: { item: 'iron_ore', count: 5 },
  },
  devour_copper_ore: {
    name: 'Devour Copper Ore',
    machine: 'maw',
    ticks: 40,
    inputs: {},
    output: { item: 'copper_ore', count: 5 },
  },
  devour_coal: {
    name: 'Devour Coal',
    machine: 'maw',
    ticks: 40,
    inputs: {},
    output: { item: 'coal', count: 5 },
  },
  devour_stone: {
    name: 'Devour Stone',
    machine: 'maw',
    ticks: 40,
    inputs: {},
    output: { item: 'stone', count: 5 },
  },
  devour_crystal: {
    name: 'Devour Crystal',
    machine: 'maw',
    ticks: 60,
    inputs: {},
    output: { item: 'crystal', count: 5 },
  },
  devour_soul_essence: {
    name: 'Devour Soul Essence',
    machine: 'maw',
    ticks: 60,
    inputs: {},
    output: { item: 'soul_essence', count: 5 },
  },
  devour_still_iron: {
    name: 'Devour Still Iron',
    machine: 'maw',
    ticks: 60,
    inputs: {},
    output: { item: 'still_iron', count: 5 },
    rules: 'linked',
  },
  smelt_steel_from_ore: {
    name: 'Smelt Steel from Ore',
    machine: 'demon_forge',
    ticks: 20,
    inputs: { iron_ore: 3, coal: 1 },
    output: { item: 'steel', count: 1 },
  },
});

const entries = Object.entries(RECIPES);

/** How a machine gets a resource out of the ground, or `null` if it cannot. */
export function extractionRecipe(
  machine: Recipe['machine'],
  deposit: DepositResource,
): string | null {
  const found = entries.find(
    ([, recipe]) => recipe.machine === machine && recipe.output.item === deposit,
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

/** All recipes of a machine, for the player to choose from. */
export function recipesOf(machine: Recipe['machine']): [string, Recipe][] {
  return entries.filter(([, recipe]) => recipe.machine === machine);
}

/** The recipe that makes an item. The first one, if there are several. */
export const recipeMaking = (item: ItemId): string | null =>
  Object.entries(RECIPES).find(([, { output }]) => output.item === item)?.[0] ?? null;
