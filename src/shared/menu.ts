import type { Character, Ground, Look } from './planet';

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
  /** Closes the menu and starts the game. */
  start(choice: Choice): void;
  /** Whether a save can be opened. One that cannot is reported and set aside. */
  check(key: string): Promise<boolean>;
  randomPlanet(): number;
  /** What a new game on the round planet with this number is like. */
  describe(seed: number): Character & { readonly look: Look };
}
