import { z } from 'zod';
import { ITEM_IDS } from '../shared/items';
import { opensSchema } from './opens';
import { RECIPES } from './recipes';
import { BASIC_DEPOSITS, type BasicDeposit } from './resources';

const stageSchema = z.strictObject({
  name: z.string().min(1),
  demand: z.partialRecord(z.enum(ITEM_IDS), z.number().int().positive()),
  /** Given when the stage is complete: whatever the next one needs. */
  opens: opensSchema,
  insight: z.number().int().positive(),
});

export type EngineStage = z.infer<typeof stageSchema>;

/** Canonical values: docs/GAME_DESIGN.md. */
export const ENGINE_STAGES: readonly EngineStage[] = z
  .array(stageSchema)
  .min(1)
  .parse([
    {
      name: 'Ignition',
      demand: { iron_plate: 100 },
      opens: { buildings: ['splitter', 'junction'] },
      insight: 1,
    },
    {
      name: 'First Hunger',
      demand: { iron_plate: 300, copper_plate: 200 },
      opens: { buildings: ['generator', 'power_pole', 'assembler'] },
      insight: 1,
    },
    {
      name: 'The Mechanism',
      demand: { cog: 150, relay: 150 },
      opens: { buildings: ['arc_furnace'] },
      insight: 2,
    },
    {
      name: 'Iron Will',
      demand: { steel: 300 },
      opens: { buildings: ['deep_extractor'], recipes: ['assemble_resonator'] },
      insight: 2,
    },
    { name: 'The Deep', demand: { crystal: 200, steel: 100 }, opens: {}, insight: 2 },
    {
      name: 'Resonance',
      demand: { resonator: 150, relay: 150 },
      opens: { buildings: ['gate'], recipes: ['extract_soul_essence'] },
      insight: 2,
    },
    {
      name: 'Exhumation',
      demand: { soul_essence: 200, resonator: 100 },
      opens: { buildings: ['soul_forge'] },
      insight: 1,
    },
    {
      name: 'Refinement',
      demand: { refined_essence: 200, steel: 150 },
      opens: { buildings: ['infernal_generator', 'infernal_pole'], recipes: ['forge_soulsteel'] },
      insight: 1,
    },
    {
      name: 'Soulsteel',
      demand: { soulsteel: 150, resonator: 150 },
      opens: { recipes: ['forge_fettered_core'] },
      insight: 2,
    },
    {
      name: 'The Binding',
      demand: { fettered_core: 100, steel: 300 },
      opens: { buildings: ['maw', 'ward'] },
      insight: 1,
    },
    {
      name: 'Appetite',
      demand: { iron_plate: 1500, fettered_core: 100 },
      opens: { buildings: ['demon_forge'] },
      insight: 1,
    },
    {
      name: 'Dominion',
      demand: { steel: 1000, fettered_core: 150 },
      opens: { buildings: ['barge_pad', 'heater'] },
      insight: 2,
    },
    {
      name: 'Landfall',
      demand: { still_iron: 300, steel: 500 },
      opens: { recipes: ['awaken_iron'] },
      insight: 1,
    },
    { name: 'The Waking', demand: { awakened_iron: 150 }, opens: {}, insight: 1 },
    {
      name: 'The Second Mouth',
      demand: { awakened_iron: 300, fettered_core: 150 },
      opens: {},
      insight: 2,
    },
  ]);

/** The stage that an Engine wants, if it is fed those before `until`. */
export const stageBefore = (until: number, stage: number): EngineStage | undefined =>
  stage < until ? ENGINE_STAGES[stage] : undefined;

/** The ore that the first stage is made from. */
export function firstOre(): BasicDeposit {
  const demand = ENGINE_STAGES[0]?.demand ?? {};
  const ore = BASIC_DEPOSITS.find((resource) =>
    Object.values(RECIPES).some(
      ({ inputs, output }) => inputs[resource] !== undefined && demand[output.item] !== undefined,
    ),
  );
  if (!ore) throw new Error('No recipe turns a deposit into what the first Engine stage needs');
  return ore;
}
