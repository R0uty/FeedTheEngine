import type { Speed } from '../shared/hud';

const TICKS_PER_SECOND = 20;
const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
const MAX_TICKS_PER_FRAME = 10;

/** Converts elapsed real time into a whole number of simulation ticks. */
export class Clock {
  paused = false;
  speed: Speed = 1;
  #pendingMs = 0;

  /** How far time has come towards the next tick, from 0 to 1. */
  get fraction(): number {
    return this.#pendingMs / MS_PER_TICK;
  }

  advance(elapsedMs: number): number {
    if (this.paused) return 0;
    this.#pendingMs += elapsedMs * this.speed;
    const due = Math.floor(this.#pendingMs / MS_PER_TICK);
    if (due > MAX_TICKS_PER_FRAME) {
      // Too far behind: slow the game down rather than freeze it catching up.
      this.#pendingMs = 0;
      return MAX_TICKS_PER_FRAME;
    }
    this.#pendingMs -= due * MS_PER_TICK;
    return due;
  }
}
