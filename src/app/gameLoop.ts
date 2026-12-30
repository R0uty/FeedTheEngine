import type { ClockControls, FieldLevel, HudModel, JourneyStatus, Speed } from '../shared/hud';
import { itemEntries } from '../shared/items';
import type { PlanetId } from '../shared/planet';
import type { Simulation } from '../simulation/simulation';
import { Clock } from './clock';
import { SteadyGuide } from './steadyGuide';

const HUD_INTERVAL_MS = 200;

/** Drives the simulation from animation frames and publishes the HUD model. */
export class GameLoop implements ClockControls {
  readonly #simulation: Simulation;
  readonly #selectedId: () => number | null;
  readonly #publish: (hud: HudModel) => void;
  readonly #viewed: () => PlanetId;
  readonly #pointedField: () => FieldLevel | null;
  readonly #onLeaving: () => void;
  #isLeaving = false;
  readonly #clock = new Clock();
  readonly #guide = new SteadyGuide();
  #hidden = false;
  #lastFrameMs: number | null = null;
  #lastPublishMs = -Infinity;

  /** `onLeaving` is called once, when the countdown is over. Time stands still from then on. */
  constructor(
    simulation: Simulation,
    selectedId: () => number | null,
    publish: (hud: HudModel) => void,
    viewed: () => PlanetId = () => 'home',
    pointedField: () => FieldLevel | null = () => null,
    onLeaving: () => void = () => undefined,
  ) {
    this.#onLeaving = onLeaving;
    this.#pointedField = pointedField;
    this.#viewed = viewed;
    this.#simulation = simulation;
    this.#selectedId = selectedId;
    this.#publish = publish;
  }

  /** How far time has come towards the next tick, from 0 to 1. For smooth drawing. */
  get tickFraction(): number {
    return this.#clock.fraction;
  }

  frame(nowMs: number): void {
    if (this.#hidden) return;
    const elapsedMs = this.#lastFrameMs === null ? 0 : nowMs - this.#lastFrameMs;
    this.#lastFrameMs = nowMs;

    const ticks = this.#isLeaving ? 0 : this.#clock.advance(elapsedMs);
    for (let i = 0; i < ticks && !this.#simulation.isLeaving; i++) this.#simulation.tick();
    if (this.#clock.paused || this.#simulation.isLeaving) this.#simulation.applyCommands();
    if (this.#simulation.isLeaving && !this.#isLeaving) {
      this.#isLeaving = true;
      this.publishNow();
      this.#onLeaving();
    }

    if (nowMs - this.#lastPublishMs >= HUD_INTERVAL_MS) {
      this.#lastPublishMs = nowMs;
      this.publishNow();
    }
  }

  /** Time spent hidden is forgotten: browsers throttle hidden tabs, so it cannot be simulated reliably. */
  setHidden(hidden: boolean): void {
    this.#hidden = hidden;
    this.#lastFrameMs = null;
  }

  togglePause(): void {
    this.#clock.paused = !this.#clock.paused;
    this.publishNow();
  }

  setSpeed(speed: Speed): void {
    this.#clock.speed = speed;
    this.#clock.paused = false;
    this.publishNow();
  }

  /** For actions of the player, which should show at once. */
  publishNow(): void {
    const selectedId = this.#selectedId();
    const planet = this.#viewed();
    const { stock, power } = this.#simulation.planet(planet) ?? this.#simulation;
    this.#publish({
      tick: this.#simulation.state.tick,
      paused: this.#clock.paused,
      speed: this.#clock.speed,
      engine: this.#simulation.engineProgress,
      journey: this.#journey,
      planet,
      look: this.#simulation.state.look,
      landed: this.#simulation.planet('frozen') !== undefined,
      stock,
      rates: this.#simulation.rates,
      power,
      // Copies, as the originals change in place and React would see no difference.
      research: structuredClone(this.#simulation.state.research),
      technologies: [...this.#simulation.state.technologies],
      guide: this.#guide.show(this.#simulation.guide, this.#lastFrameMs ?? 0),
      inspection: selectedId === null ? null : this.#simulation.inspect(selectedId),
      pointedField: this.#pointedField(),
    });
  }

  get #journey(): JourneyStatus | null {
    const { state, departure } = this.#simulation;
    const { journey } = state;
    const here = journey?.system.planets[journey.planet];
    if (!journey || !here) return null;
    const gate = state.planets.home.buildings.find((building) => building.type === 'gate');
    const cargo = itemEntries(gate?.cargo ?? {}).map(([item, count]) => ({ item, count }));
    return { place: journey.place, name: here.name, kind: here.kind, ...departure, cargo };
  }
}
