import { BUILDINGS } from '../data/buildings';
import { powerNeed } from '../data/power';
import { RECIPES, recipeUsing, type Recipe } from '../data/recipes';
import type { MachineStatus } from '../shared/hud';
import { addItems, itemEntries, type ItemId } from '../shared/items';
import { FULL } from './power';
import type { MachineState, Statistics } from './state';

/** Buffers hold this many crafts' worth. */
const BUFFERED_CRAFTS = 2;

type ReadonlyMachine = Readonly<MachineState>;

export function recipeOf(machine: ReadonlyMachine): Recipe | null {
  return machine.recipeId === null ? null : (RECIPES[machine.recipeId] ?? null);
}

const picksRecipeByItem = ({ type }: ReadonlyMachine) =>
  BUILDINGS[type].machine?.recipeFrom === 'first_item';

const isEmpty = ({ crafting, input, output }: ReadonlyMachine) =>
  !crafting && itemEntries(input).length === 0 && itemEntries(output).length === 0;

/** The recipe a machine would use for an item now: its own, or another if it is free to choose. */
function recipeFor(machine: ReadonlyMachine, item: ItemId): string | null {
  if (recipeOf(machine)?.inputs[item]) return machine.recipeId;
  const free = picksRecipeByItem(machine) && (machine.recipeId === null || isEmpty(machine));
  return free ? recipeUsing(machine.type, item) : null;
}

/** Whether the machine takes the item, now or once it has room or is empty. */
export function usesItem(machine: ReadonlyMachine, item: ItemId): boolean {
  if (picksRecipeByItem(machine)) return recipeUsing(machine.type, item) !== null;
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

/** `work` is what the machine gets done in this tick: 1000 at full power and normal speed. */
export function stepMachine(machine: MachineState, statistics: Statistics, work: number): void {
  const recipe = recipeOf(machine);
  if (!machine.enabled || !recipe) return;

  if (machine.crafting) {
    machine.progress += work;
    if (machine.progress < recipe.ticks * FULL) return;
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
export function machineStatus(machine: ReadonlyMachine, power: number): MachineStatus {
  if (!machine.enabled) return 'disabled';
  const recipe = recipeOf(machine);
  if (!recipe) return picksRecipeByItem(machine) ? 'no_input' : 'no_recipe';
  if (!machine.crafting) {
    if (!hasRoomForOutput(machine, recipe)) return 'output_full';
    if (missesInput(machine, recipe)) return 'no_input';
  }
  if (powerNeed(machine).kW === 0 || power === FULL) return 'working';
  return power === 0 ? 'no_power' : 'low_power';
}
