import type { Character, Ground } from './planet';

/** What the player wants to play. `continue` is the newest save that can be opened. */
export type Choice =
  { kind: 'continue' } | { kind: 'load'; key: string } | { kind: 'new'; ground: Ground };

export interface MenuControls {
  /** Closes the menu and starts the game. */
  start(choice: Choice): void;
  /** Whether a save can be opened. One that cannot is reported and set aside. */
  check(key: string): Promise<boolean>;
  randomPlanet(): number;
  /** Shows the planet from far away until it is stopped, and says what it is like. */
  survey(ground: Ground, canvas: HTMLCanvasElement): Survey;
}

export interface Survey {
  readonly character: Character;
  stop(): void;
}
