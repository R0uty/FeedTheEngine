import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createWorldView } from '../game/createWorldView';
import { Tools } from '../game/tools';
import { Simulation } from '../simulation/simulation';
import { Hud } from '../ui/Hud';
import { useHudStore } from '../ui/hudStore';
import { useToolStore } from '../ui/toolStore';
import { GameLoop } from './gameLoop';
import './styles.css';

function requireElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id} in index.html`);
  return element;
}

if (!document.createElement('canvas').getContext('webgl')) {
  const message = document.createElement('p');
  message.role = 'alert';
  message.className = 'p-8 text-bone';
  message.textContent =
    'Feed The Engine needs WebGL. Turn on hardware acceleration or try another browser.';
  requireElement('hud').append(message);
  throw new Error('WebGL is not available');
}

/** One fixed map until there is a menu for starting a new game. */
const SEED = 1;

/** `?benchmark=factory` opens the large factory of the benchmark, during development only. */
const simulation = new Simulation(
  import.meta.env.DEV && location.search === '?benchmark=factory'
    ? (await import('./benchmarkFactory')).benchmarkFactory()
    : SEED,
);
const loop = new GameLoop(
  simulation,
  () => tools.selected?.id ?? null,
  (hud) => useHudStore.setState(hud),
);
const tools: Tools = new Tools(simulation, (model) => {
  useToolStore.setState(model);
  loop.publishNow();
});

const game = createWorldView({
  element: requireElement('world'),
  source: simulation,
  tools,
  togglePause: () => loop.togglePause(),
  tickFraction: () => loop.tickFraction,
});
createRoot(requireElement('hud')).render(
  <StrictMode>
    <Hud clock={loop} tools={tools} />
  </StrictMode>,
);

if (import.meta.env.DEV && location.search === '?benchmark') {
  void import('../game/spriteBenchmark').then(({ startSpriteBenchmark }) =>
    startSpriteBenchmark(game),
  );
}

document.addEventListener('visibilitychange', () => loop.setHidden(document.hidden));
loop.setHidden(document.hidden);

function onFrame(nowMs: number): void {
  loop.frame(nowMs);
  requestAnimationFrame(onFrame);
}
requestAnimationFrame(onFrame);
