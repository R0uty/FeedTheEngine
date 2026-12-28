import type { ClockControls, HudModel } from '../shared/hud';
import type { Simulation } from '../simulation/simulation';
import { Clock } from './clock';

const HUD_INTERVAL_MS = 200;

/** Drives the simulation from animation frames and publishes the HUD model. */
export class GameLoop implements ClockControls {
  readonly #simulation: Simulation;
  readonly #publish: (hud: HudModel) => void;
  readonly #clock = new Clock();
  #hidden = false;
  #lastFrameMs: number | null = null;
  #lastPublishMs = -Infinity;

  constructor(simulation: Simulation, publish: (hud: HudModel) => void) {
    this.#simulation = simulation;
    this.#publish = publish;
  }

  frame(nowMs: number): void {
    if (this.#hidden) return;
    const elapsedMs = this.#lastFrameMs === null ? 0 : nowMs - this.#lastFrameMs;
    this.#lastFrameMs = nowMs;

    const ticks = this.#clock.advance(elapsedMs);
    for (let i = 0; i < ticks; i++) this.#simulation.tick();
    if (this.#clock.paused) this.#simulation.applyCommands();

    if (nowMs - this.#lastPublishMs >= HUD_INTERVAL_MS) {
      this.#lastPublishMs = nowMs;
      this.#publishHud();
    }
  }

  /** Time spent hidden is forgotten: browsers throttle hidden tabs, so it cannot be simulated reliably. */
  setHidden(hidden: boolean): void {
    this.#hidden = hidden;
    this.#lastFrameMs = null;
  }

  togglePause(): void {
    this.#clock.paused = !this.#clock.paused;
    this.#publishHud();
  }

  #publishHud(): void {
    this.#publish({ tick: this.#simulation.state.tick, paused: this.#clock.paused });
  }
}
