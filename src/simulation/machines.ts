import { BUILDINGS, feedOf } from '../data/buildings';
import { powerNeed } from '../data/power';
import { RECIPES, recipeUsing, type Recipe } from '../data/recipes';
import { isDemonType } from '../shared/building';
import type { MachineStatus } from '../shared/hud';
import { addItems, itemEntries, type ItemId } from '../shared/items';
import type { Doing } from './corruption';
import { FULL } from './power';
import type { MachineState, Statistics } from './state';

/** Buffers hold this many crafts' worth. */
const BUFFERED_CRAFTS = 2;

/** Pieces that a Demon Engine holds besides the one it eats. */
const FEED_BUFFER = 2;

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

const eats = ({ type }: ReadonlyMachine, item: ItemId) =>
  isDemonType(type) && feedOf(type).item === item;

/** Whether the machine takes the item, now or once it has room or is empty. */
export function usesItem(machine: ReadonlyMachine, item: ItemId): boolean {
  if (eats(machine, item)) return true;
  if (picksRecipeByItem(machine)) return recipeUsing(machine.type, item) !== null;
  return recipeFor(machine, item) !== null;
}

/** Takes an item from a conveyor if there is room for it. */
export function acceptItem(machine: MachineState, item: ItemId): boolean {
  if (machine.feed && eats(machine, item)) {
    if ((machine.feed.items[item] ?? 0) >= FEED_BUFFER) return false;
    addItems(machine.feed.items, item, 1);
    return true;
  }
  const recipeId = recipeFor(machine, item);
  if (recipeId === null) return false;
  const perCraft = RECIPES[recipeId]?.inputs[item] ?? 0;
  if ((machine.input[item] ?? 0) >= perCraft * BUFFERED_CRAFTS) return false;
  machine.recipeId = recipeId;
  addItems(machine.input, item, 1);
  return true;
}

/** Whether it gets its items out of the ground. */
export const isDrill = ({ type }: ReadonlyMachine) =>
  BUILDINGS[type].machine?.recipeFrom === 'deposit';

function missesInput(machine: ReadonlyMachine, recipe: Recipe): boolean {
  return itemEntries(recipe.inputs).some(([item, needed]) => (machine.input[item] ?? 0) < needed);
}

function hasRoomForOutput(machine: ReadonlyMachine, { output }: Recipe): boolean {
  return (machine.output[output.item] ?? 0) + output.count <= output.count * BUFFERED_CRAFTS;
}

/**
 * `work` is what the machine gets done in this tick: 1000 at full power and normal speed. Returns how
 * many items it extracted.
 */
export function stepMachine(machine: MachineState, statistics: Statistics, work: number): number {
  const recipe = recipeOf(machine);
  if (!machine.enabled || !recipe) return 0;
  let extracted = 0;

  if (machine.crafting) {
    machine.progress += work;
    if (machine.progress < recipe.ticks * FULL) return 0;
    machine.crafting = false;
    machine.progress = 0;
    const { item, count } = recipe.output;
    const inputs = itemEntries(recipe.inputs);
    addItems(machine.output, item, count);
    if (inputs.length === 0) extracted = count;
    addItems(inputs.length === 0 ? statistics.extracted : statistics.crafted, item, count);
    for (const [input, used] of inputs) addItems(statistics.consumed, input, used);
  }

  if (missesInput(machine, recipe) || !hasRoomForOutput(machine, recipe)) return extracted;
  for (const [item, needed] of itemEntries(recipe.inputs)) addItems(machine.input, item, -needed);
  machine.crafting = true;
  return extracted;
}

const isStarving = ({ feed }: ReadonlyMachine) =>
  feed !== undefined && feed.left === 0 && itemEntries(feed.items).length === 0;

/**
 * The same for a Demon Engine, which eats only while it crafts. `percent` is how long a piece lasts;
 * 100 is normal.
 */
export function stepDemon(
  machine: MachineState,
  statistics: Statistics,
  work: number,
  percent: number,
): { doing: Doing; extracted: number } {
  const { feed, type } = machine;
  if (!feed || !isDemonType(type)) throw new Error('Not a Demon Engine');
  let done = 0;
  if (machine.crafting) {
    const { item, ticks } = feedOf(type);
    if (feed.left < work && feed.items[item]) {
      addItems(feed.items, item, -1);
      addItems(statistics.consumed, item, 1);
      feed.left += ticks * 10 * percent;
    }
    done = Math.min(work, feed.left);
    feed.left -= done;
  }
  const extracted = stepMachine(machine, statistics, done);
  if (done > 0) return { doing: 'working', extracted };
  return { doing: isStarving(machine) ? 'starving' : 'waiting', extracted };
}

/** Derived rather than stored, so it can never disagree with the facts. */
export function machineStatus(
  machine: ReadonlyMachine,
  power: number,
  frozen = false,
  exhausted = false,
): MachineStatus {
  if (!machine.enabled) return 'disabled';
  if (frozen) return 'frozen';
  if (isStarving(machine)) return 'starving';
  const recipe = recipeOf(machine);
  if (!recipe) return picksRecipeByItem(machine) ? 'no_input' : 'no_recipe';
  if (!machine.crafting) {
    if (!hasRoomForOutput(machine, recipe)) return 'output_full';
    if (missesInput(machine, recipe)) return 'no_input';
  }
  const isPowered = powerNeed(machine).kW === 0 || power === FULL;
  if (!isPowered && power === 0) return 'no_power';
  if (exhausted) return 'exhausted';
  return isPowered ? 'working' : 'low_power';
}
