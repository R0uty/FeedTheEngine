export const MANUAL_SLOTS = ['slot-1', 'slot-2', 'slot-3'] as const;
export type ManualSlot = (typeof MANUAL_SLOTS)[number];

/** Why a save cannot be opened. */
export type SaveProblem = 'damaged' | 'newer_version';

/** What the player sees of a save. */
export interface SaveInfo {
  /** A manual slot, an autosave slot, or its own key for a save that was set aside. */
  key: string;
  /** Higher is newer. The clock of the computer may jump, so it does not decide this. */
  order: number;
  /** Milliseconds since 1970. */
  savedAt: number;
  tick: number;
  /** The Engine stage reached. */
  stage: number;
  /** Set for saves that could not be opened. They are kept, but never overwritten or continued. */
  problem: SaveProblem | null;
}

export type SaveNotice =
  /** The newest saves could not be opened, so an older one was, or a new game was started. */
  | { kind: 'fell_back'; problem: SaveProblem; opened: SaveInfo | null }
  /** The chosen save could not be opened. The current game goes on. */
  | { kind: 'unreadable'; problem: SaveProblem }
  | { kind: 'save_failed' }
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
  /** Autosaves the current game first. */
  newGame(): Promise<void>;
  dismissNotice(): void;
}
