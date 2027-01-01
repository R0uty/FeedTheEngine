import type { Corrupted, ItemCount } from './hud';
import type { ItemId } from './items';
import type { BuildableType, PlacedBuilding, PlacementProblem } from './building';

/** What the player is doing. Kept apart from the HUD model, which carries simulation data. */
export interface ToolModel {
  mode: 'select' | 'build' | 'demolish';
  /** The chosen building in build mode. */
  building: BuildableType | null;
  /** Why the current preview cannot be built, or the building under the pointer not demolished. */
  problem:
    | PlacementProblem
    | 'crosses_conveyor'
    | 'not_removable'
    /** The Gate, once the Engine is overloaded. */
    | 'way_out'
    | null;
  /** What the preview needs that is not open yet, if that is the problem. */
  locked: BuildableType | null;
  selected: PlacedBuilding | null;
  /** What the current preview takes from the Core. */
  cost: ItemCount[];
  /** What lies in the ground under the pointer. */
  deposit: ItemId | null;
  /** How much of the ground is corrupted below a machine or Research Lab that can be placed there. `null` for all else. */
  corrupted: Corrupted | null;
  /** The save before the overload failed, so the overload waits for a second word. */
  isUnsaved: boolean;
  /** A ball is seen from afar: tools do nothing, and the mouse spins it. */
  isResting: boolean;
  /** A ball is seen close by, and nothing in view was ever uncovered. */
  isLost: boolean;
}

/** What the build bar may do. */
export interface ToolControls {
  /** Choosing the current building again puts it away. */
  chooseBuilding(type: BuildableType): void;
  toggleDemolish(): void;
  /** Switches the selected machine off or on. */
  toggleSelectedMachine(): void;
  /** Chooses what the selected machine makes. */
  setSelectedRecipe(recipeId: string): void;
  /** Starts the second planet from the selected Barge Pad. */
  land(): void;
  /**
   * Starts the countdown after which the planet is left. It cannot be stopped. If the game could not
   * be saved before, only the second call does it.
   */
  overload(): void;
}
