import { RECIPES, recipeUsing, type Recipe } from '../data/recipes';
import type { MachineStatus } from '../shared/hud';
import type { ItemId } from '../shared/items';
import { addItems, itemEntries, type MachineState, type Statistics } from './state';

const WORK_PER_TICK = 1000;
/** Buffers hold this many crafts' worth. */
const BUFFERED_CRAFTS = 2;

type ReadonlyMachine = Readonly<MachineState>;

export function recipeOf(machine: ReadonlyMachine): Recipe | null {
  return machine.recipeId === null ? null : (RECIPES[machine.recipeId] ?? null);
}

/** The recipe a machine would use for an item: its own, or its first if it has none yet. */
function recipeFor(machine: ReadonlyMachine, item: ItemId): string | null {
  const recipeId = machine.recipeId ?? recipeUsing(machine.type, item);
  return recipeId !== null && RECIPES[recipeId]?.inputs[item] ? recipeId : null;
}

/** Whether the machine could ever use the item. */
export function usesItem(machine: ReadonlyMachine, item: ItemId): boolean {
  return recipeFor(machine, item) !== null;
}

/** Takes an item from a conveyor if there is room for it. */
export function acceptItem(machine: MachineState, item: ItemId): boolean {
  const recipeId = recipeFor(machine, item);
  if (recipeId === null) return false;
  const perCraft = RECIPES[recipeId]?.inputs[item] ?? 0;
  if ((machine.input[item] ?? 0) >= perCraft * BUFFERED_CRAFTS) return false;
  machine.recipeId = recipeId;
  addItems(machine.input, item, 1);
  return true;
}

function missesInput(machine: ReadonlyMachine, recipe: Recipe): boolean {
  return itemEntries(recipe.inputs).some(([item, needed]) => (machine.input[item] ?? 0) < needed);
}

function hasRoomForOutput(machine: ReadonlyMachine, { output }: Recipe): boolean {
  return (machine.output[output.item] ?? 0) + output.count <= output.count * BUFFERED_CRAFTS;
}

export function stepMachine(machine: MachineState, statistics: Statistics): void {
  const recipe = recipeOf(machine);
  if (!machine.enabled || !recipe) return;

  if (machine.crafting) {
    machine.progress += WORK_PER_TICK;
    if (machine.progress < recipe.ticks * WORK_PER_TICK) return;
    machine.crafting = false;
    machine.progress = 0;
    const { item, count } = recipe.output;
    const inputs = itemEntries(recipe.inputs);
    addItems(machine.output, item, count);
    addItems(inputs.length === 0 ? statistics.extracted : statistics.crafted, item, count);
    for (const [input, used] of inputs) addItems(statistics.consumed, input, used);
  }

  if (missesInput(machine, recipe) || !hasRoomForOutput(machine, recipe)) return;
  for (const [item, needed] of itemEntries(recipe.inputs)) addItems(machine.input, item, -needed);
  machine.crafting = true;
}

/** Derived rather than stored, so it can never disagree with the facts. */
export function machineStatus(machine: ReadonlyMachine): MachineStatus {
  if (!machine.enabled) return 'disabled';
  if (machine.crafting) return 'working';
  const recipe = recipeOf(machine);
  if (recipe && !hasRoomForOutput(machine, recipe)) return 'output_full';
  if (!recipe || missesInput(machine, recipe)) return 'no_input';
  return 'working';
}
