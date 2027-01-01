import { OrbitView } from '../game/OrbitView';
import type { Tile } from '../shared/building';
import type { Approaching, SystemPlanet, Verdict } from '../shared/planet';
import { makePlanet } from '../world/belt';
import { gridOf } from '../world/grid';
import { choosePlace, judge } from '../world/landing';

/** Asks once for each tile, whoever wants to know. */
export function askOnce(ask: (at: Tile) => Verdict): (at: Tile) => Verdict {
  const grid = gridOf('belt');
  const known = new Map<number, Verdict>();
  return (at) => {
    const key = grid.key(at.x, at.y);
    const verdict = known.get(key) ?? ask(at);
    known.set(key, verdict);
    return verdict;
  };
}

/** Shows a planet for the landing screen, which knows neither its map nor the renderer. */
export function approach(
  element: HTMLElement,
  { seed, kind, look }: SystemPlanet,
  isCalm: boolean,
): Approaching & { readonly view: OrbitView } {
  const planet = makePlanet(seed, kind);
  const verdictOn = askOnce((at) => judge(planet, at));
  const view = new OrbitView(element, planet, look, (at) => verdictOn(at).ok);
  view.camera.isCalm = isCalm;
  const approaching: ReturnType<typeof approach> = {
    view,
    judge: verdictOn,
    choose() {
      const at = choosePlace(planet);
      view.show(at);
      return at;
    },
    mark(at) {
      view.mark = at;
    },
    onPoint: null,
    onClick: null,
    get isSeen() {
      return view.isSeen;
    },
    onSeen: null,
    move: (dx, dy) => view.move(dx, dy),
    stop: () => view.stop(),
  };
  view.onPoint = (at) => approaching.onPoint?.(at);
  view.onClick = (at) => approaching.onClick?.(at);
  view.onSeen = () => approaching.onSeen?.();
  // For the browser tests, which look at what the page does not tell.
  if (import.meta.env.DEV) Object.assign(window, { approaching, orbitView: view });
  return approaching;
}
