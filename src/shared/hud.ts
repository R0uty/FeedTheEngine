/** Small summary of the game for React. Published at most 5 times per second. */
export interface HudModel {
  tick: number;
  paused: boolean;
}

/** What the UI may ask of the clock. Gameplay changes go through simulation commands instead. */
export interface ClockControls {
  togglePause(): void;
}
