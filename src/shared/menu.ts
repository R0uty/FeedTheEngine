import type { Tile } from './building';
import type { LandingProblem } from './hud';
import type { Ground, StarSystem } from './planet';

/** What the player wants to play. `continue` is the newest save that can be opened. */
export type Choice =
  | { kind: 'continue' }
  | { kind: 'load'; key: string }
  | { kind: 'new'; ground: Ground }
  /** Not chosen in the menu: the planet before was left, and the page started again. */
  | ({ kind: 'carry_on' } & Carried);

/** A game on its way to the next planet, as the text of a save. */
export interface Carried {
  readonly text: string;
  readonly game: string | undefined;
  /**
   * The highest `order` of any save when it was handed over, also of one that failed. Saves of the same
   * game above it were made after the arrival.
   */
  readonly newest?: number | undefined;
}

export interface MenuControls {
  /** Opens a save and closes the menu. */
  start(choice: Extract<Choice, { kind: 'continue' | 'load' }>): void;
  /**
   * Starts a new game at a place on a planet of a system and closes the menu, or says why the Engine
   * cannot land there. Nothing is stored before that.
   */
  land(system: StarSystem, planet: number, at: Tile): Promise<LandingProblem | null>;
  /** Whether a save can be opened. One that cannot is reported and set aside. */
  check(key: string): Promise<boolean>;
  /** The number of any star system. */
  randomSystem(): number;
}
