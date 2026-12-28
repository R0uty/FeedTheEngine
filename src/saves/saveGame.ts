import { z } from 'zod';
import { MACHINE_TYPES } from '../shared/building';
import { ITEM_IDS } from '../shared/items';
import type { SimulationState } from '../simulation/simulation';

const SAVE_VERSION = 1;

const whole = z.number().int().nonnegative();
const counts = z.partialRecord(z.enum(ITEM_IDS), whole);
const side = z.union([z.literal(0), z.literal(1), z.literal(2)]);
const rotation = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const item = z.enum(ITEM_IDS);
const lane = z.strictObject({ item, direction: rotation }).nullable();
const located = {
  id: whole,
  x: whole,
  y: whole,
  rotation,
};

const building = z.discriminatedUnion('type', [
  z.strictObject({
    ...located,
    type: z.enum(MACHINE_TYPES),
    enabled: z.boolean(),
    recipeId: z.string().nullable(),
    crafting: z.boolean(),
    progress: whole,
    input: counts,
    output: counts,
  }),
  z.strictObject({
    ...located,
    type: z.literal('conveyor'),
    items: z.array(z.strictObject({ item, pos: whole.max(256), from: side })),
    nextInput: side,
  }),
  z.strictObject({
    ...located,
    type: z.literal('splitter'),
    item: item.nullable(),
    nextOutput: side,
  }),
  z.strictObject({ ...located, type: z.literal('junction'), lanes: z.tuple([lane, lane]) }),
  z.strictObject({ ...located, type: z.literal('storage'), items: z.array(item) }),
  z.strictObject({ ...located, type: z.literal('generator'), fuel: counts, energy: whole }),
  z.strictObject({ ...located, type: z.literal('power_pole') }),
  z.strictObject({ ...located, type: z.literal('core'), stock: counts }),
  z.strictObject({
    ...located,
    type: z.literal('engine'),
    stage: whole,
    delivered: counts,
    totals: counts,
  }),
]);

const stateSchema: z.ZodType<SimulationState> = z.strictObject({
  tick: whole,
  seed: z.number().int(),
  nextId: whole,
  buildings: z.array(building),
  statistics: z.strictObject({
    extracted: counts,
    crafted: counts,
    consumed: counts,
    delivered: counts,
  }),
});

const saveSchema = z.strictObject({
  version: z.literal(SAVE_VERSION),
  /** Milliseconds since 1970. */
  savedAt: whole,
  state: stateSchema,
});

export type SaveGame = z.infer<typeof saveSchema>;

export function serializeSave(state: SimulationState, savedAt: number): string {
  return JSON.stringify({ version: SAVE_VERSION, savedAt, state });
}

/** Throws if the text is not a valid save. */
export function parseSave(text: string): SaveGame {
  return saveSchema.parse(JSON.parse(text));
}
