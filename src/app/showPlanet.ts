import { OrbitView } from '../game/OrbitView';
import type { Tile } from '../shared/building';
import { PLANET_NUMBERS, type SystemPlanet } from '../shared/planet';
import { makePlanet } from '../world/belt';
import { makeSystem } from '../world/system';
import { loadSettings } from './settingsStorage';

/**
 * The planet that `?planet=<number of a system>` asks for, during development only. The first of the
 * system, or another with `&place=<1 to 6>`. `null` if the address asks for none that there is.
 */
export function planetIn(address: string): SystemPlanet | null {
  const query = new URLSearchParams(address);
  const number = Number(query.get('planet') ?? NaN);
  const { least, most } = PLANET_NUMBERS;
  if (!Number.isInteger(number) || number < least || number > most) return null;
  return makeSystem(number).planets[Number(query.get('place') ?? 1) - 1] ?? null;
}

/** Shows it without a game, and says in words which tile lies under the pointer. */
export function showPlanet(element: HTMLElement, hud: HTMLElement, planet: SystemPlanet): void {
  const { seed, kind, look, name } = planet;
  const view = new OrbitView(element, makePlanet(seed, kind), look);
  view.camera.isCalm = loadSettings(() => localStorage).calmEffects;
  const line = document.createElement('p');
  line.className = 'p-4 text-bone';
  hud.append(line);
  const nameOf = (tile: Tile | null) => (tile ? `${tile.x}, ${tile.y}` : 'none');
  let pointed: Tile | null = null;
  let clicked: Tile | null = null;
  const write = () => {
    line.textContent = `${name}, ${kind}. Pointed: ${nameOf(pointed)}. Clicked: ${nameOf(clicked)}.`;
  };
  view.onPoint = (tile) => {
    pointed = tile;
    write();
  };
  view.onClick = (tile) => {
    clicked = tile;
    write();
  };
  write();
  // For the browser tests, which stop it as a screen of the game will.
  Object.assign(window, { orbitView: view });
}
