import type { Ground } from './planet';

export const MANUAL_SLOTS = ['slot-1', 'slot-2', 'slot-3'] as const;
/** The last autosave of each of the games that were left for another one. */
export const LEFT_SLOTS = ['left-1', 'left-2', 'left-3', 'left-4', 'left-5'] as const;
/** The game as it was before the Engine was overloaded. A second game gets a place beside it. */
const DEPARTURE_SLOT = 'departure';
/** The places a game may use for that, the best first. */
export const departureSlots = (game: string | undefined) => [
  DEPARTURE_SLOT,
  `${DEPARTURE_SLOT}-${game}`,
];
export const isDeparture = ({ key }: SaveInfo): boolean => key.startsWith(DEPARTURE_SLOT);
/**
 * Another planet of a game, which the player left by loading a save. There is no limit on their number,
 * as each planet has one and reaching it takes a departure.
 */
export const arrivalSlot = (game: string, order: number) => `left-${game}-${order}`;
export const isArrival = ({ key }: Pick<SaveInfo, 'key'>): boolean =>
  key.startsWith('left-') && !LEFT_SLOTS.some((slot) => slot === key);
export type ManualSlot = (typeof MANUAL_SLOTS)[number];

/** Why a save cannot be opened. */
export type SaveProblem = 'damaged' | 'newer_version';

/** What the player sees of a save. */
export interface SaveInfo {
  /**
   * A manual slot, an autosave slot, one of a game that was left, one from before or after a
   * departure, or its own key if set aside.
   */
  key: string;
  /** Higher is newer. The clock of the computer may jump, so it does not decide this. */
  order: number;
  /** Milliseconds since 1970. */
  savedAt: number;
  tick: number;
  /** The Engine stage reached. */
  stage: number;
  /** Which planet of the journey was reached. Linked games have none. */
  place?: number | undefined;
  /** Tells games apart. Saves from before there was a menu have none. */
  game?: string | undefined;
  /** The planet, and the number of its star system. Unknown of older saves and linked games. */
  at?: { name: string; system: number } | undefined;
  /** Unknown if the save is so damaged that nothing tells it any more. */
  ground?: Ground | undefined;
  /** Set for saves that could not be opened. They are kept, but never overwritten or continued. */
  problem: SaveProblem | null;
}

export type SaveNotice =
  /** The newest saves could not be opened, so an older one was, or a new game was started. */
  | {
      kind: 'fell_back';
      problem: SaveProblem;
      opened: SaveInfo | null;
      /** It came with the start of the page, and there was nowhere to keep it. */
      isLost?: true;
    }
  /** The chosen save could not be opened. The current game goes on. */
  | { kind: 'unreadable'; problem: SaveProblem }
  /** It was not the fault of a save, so all of them are where they were. */
  | { kind: 'cannot_open' }
  | { kind: 'save_failed' }
  | { kind: 'delete_failed' }
  /** Another planet could not be moved out of the way of the autosaves, which now go around it. */
  | { kind: 'cannot_keep' }
  /** The next planet could neither be saved nor handed to the page that starts again. */
  | { kind: 'cannot_carry_on' }
  /** The browser offers no storage at all. */
  | { kind: 'unavailable' }
  | { kind: 'open_elsewhere' };

export interface SavesModel {
  /** Newest first. */
  saves: SaveInfo[];
  notice: SaveNotice | null;
  /** Whether this game can be saved at all. */
  enabled: boolean;
}

export interface SaveControls {
  save(slot: ManualSlot): Promise<void>;
  /** Autosaves the current game first. */
  load(key: string): Promise<void>;
  /** For good. The game that is played goes on, and is autosaved again. */
  remove(key: string): Promise<void>;
  /** Autosaves the current game first. */
  toMenu(): Promise<void>;
  dismissNotice(): void;
}
