import type { PlanetId } from './planet';

/** What the UI may ask of the view. */
export interface ViewControls {
  show(planet: PlanetId): void;
  showOther(): void;
}
